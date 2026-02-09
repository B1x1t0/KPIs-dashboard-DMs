import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Upload, Menu, X, Users, ChevronRight, Filter, ChevronDown } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

// --- Status helpers ---

const EMOJI_MAP = {
  '🟢': { label: 'Good', color: 'bg-green-100 text-green-800', dot: 'bg-green-500', icon: '🟢' },
  '🟡': { label: 'Attention', color: 'bg-yellow-100 text-yellow-800', dot: 'bg-yellow-500', icon: '🟡' },
  '🔴': { label: 'Bad', color: 'bg-red-100 text-red-800', dot: 'bg-red-500', icon: '🔴' },
  '😀': { label: 'Good', color: 'bg-green-100 text-green-800', dot: 'bg-green-500', icon: '😀' },
  '😑': { label: 'Neutral', color: 'bg-yellow-100 text-yellow-800', dot: 'bg-yellow-500', icon: '😑' },
  '😔': { label: 'Bad', color: 'bg-red-100 text-red-800', dot: 'bg-red-500', icon: '😔' },
};

const normalizeStatus = (raw) => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (EMOJI_MAP[trimmed]) return EMOJI_MAP[trimmed];
  const lower = trimmed.toLowerCase();
  if (['green', 'good', 'ok'].includes(lower)) return EMOJI_MAP['🟢'];
  if (['yellow', 'amber', 'attention', 'warning'].includes(lower)) return EMOJI_MAP['🟡'];
  if (['red', 'bad', 'critical'].includes(lower)) return EMOJI_MAP['🔴'];
  if (['happy', ':)', 'feliz'].includes(lower)) return EMOJI_MAP['😀'];
  if (['neutral', ':|'].includes(lower)) return EMOJI_MAP['😑'];
  if (['sad', ':(', 'triste'].includes(lower)) return EMOJI_MAP['😔'];
  return null;
};

const STATUS_FIELDS = [
  { key: 'Customer', label: 'Customer' },
  { key: 'Delivery', label: 'Delivery' },
  { key: 'Financial', label: 'Financial' },
  { key: 'General Status', label: 'General Status' },
  { key: 'Hiring', label: 'Hirings' },
  { key: 'Team Health', label: 'Team Health' },
];

const StatusBadge = ({ raw, size = 'md' }) => {
  const status = normalizeStatus(raw);
  if (!status) return <span className="text-gray-400 text-sm">—</span>;
  const sizeClass = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-xl';
  return (
    <span className={sizeClass} title={status.label} role="img" aria-label={status.label}>
      {status.icon}
    </span>
  );
};

const StatusPill = ({ raw }) => {
  const status = normalizeStatus(raw);
  if (!status) return <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-gray-200 text-gray-600">N/A</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${status.color}`}>
      <span className={`w-2 h-2 rounded-full ${status.dot}`} />
      {status.label}
    </span>
  );
};

// --- Main component ---

const DMDashboard = () => {
  const [projects, setProjects] = useState(null);
  const [activeTab, setActiveTab] = useState('summary');
  const [allProjectNames, setAllProjectNames] = useState([]);
  const [isExporting, setIsExporting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('In development');
  const [dmFilter, setDmFilter] = useState('all');
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [dmDropdownOpen, setDmDropdownOpen] = useState(false);

  const statusDropdownRef = useRef(null);
  const dmDropdownRef = useRef(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target)) {
        setStatusDropdownOpen(false);
      }
      if (dmDropdownRef.current && !dmDropdownRef.current.contains(e.target)) {
        setDmDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // --- Derived filter values ---

  const statusValues = useMemo(() => {
    if (!projects) return [];
    const set = new Set();
    allProjectNames.forEach(name => {
      const val = (projects[name]['Status'] || '').trim();
      if (val) set.add(val);
    });
    return Array.from(set).sort();
  }, [projects, allProjectNames]);

  const dmValues = useMemo(() => {
    if (!projects) return [];
    const set = new Set();
    allProjectNames.forEach(name => {
      const val = (projects[name]['Delivery Manager'] || '').trim();
      if (val) set.add(val);
    });
    return Array.from(set).sort();
  }, [projects, allProjectNames]);

  // Projects filtered by header status filter (used for tabs)
  const filteredProjectNames = useMemo(() => {
    if (!projects) return [];
    if (statusFilter === 'all') return allProjectNames;
    return allProjectNames.filter(name => {
      const val = (projects[name]['Status'] || '').trim();
      return val.toLowerCase() === statusFilter.toLowerCase();
    });
  }, [projects, allProjectNames, statusFilter]);

  // Projects filtered for Summary (status + DM)
  const summaryProjectNames = useMemo(() => {
    let filtered = filteredProjectNames;
    if (dmFilter !== 'all') {
      filtered = filtered.filter(name => {
        const val = (projects[name]['Delivery Manager'] || '').trim();
        return val.toLowerCase().includes(dmFilter.toLowerCase());
      });
    }
    return filtered;
  }, [projects, filteredProjectNames, dmFilter]);

  // --- CSV parsing (handles multiline quoted fields) ---

  const parseCSV = (text) => {
    // Remove BOM
    const clean = text.replace(/^\uFEFF/, '');
    const rows = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
        current += ch;
      } else if (ch === '\n' && !inQuotes) {
        rows.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) rows.push(current);

    if (rows.length < 2) return [];

    const parseLine = (line) => {
      const result = [];
      let field = '';
      let q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          q = !q;
        } else if (c === ',' && !q) {
          result.push(field);
          field = '';
        } else {
          field += c;
        }
      }
      result.push(field);
      return result.map(f => f.trim());
    };

    const headers = parseLine(rows[0]);
    const data = [];
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i].trim()) continue;
      const values = parseLine(rows[i]);
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = values[idx] ?? '';
      });
      data.push(row);
    }
    return data;
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const parsed = parseCSV(event.target.result);
      const map = {};
      const names = [];
      parsed.forEach(row => {
        const name = (row['Project Name'] || '').trim();
        if (!name) return;
        if (!map[name]) {
          map[name] = row;
          names.push(name);
        }
      });
      setProjects(map);
      setAllProjectNames(names);
      setActiveTab('summary');
    };
    reader.readAsText(file);
  };

  // --- PDF export ---

  const exportToPDF = async () => {
    setIsExporting(true);
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const currentTab = activeTab;
      const tabs = ['summary', ...filteredProjectNames];

      for (let i = 0; i < tabs.length; i++) {
        const tab = tabs[i];
        setActiveTab(tab);
        await new Promise(r => setTimeout(r, 500));

        const el = document.getElementById('dashboard-content');
        if (!el) continue;

        const canvas = await html2canvas(el, {
          scale: 1.5, useCORS: true, logging: false,
          backgroundColor: '#f9fafb', scrollY: -window.scrollY, windowHeight: el.scrollHeight,
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.9);
        const imgW = pageWidth - 2 * margin;
        const imgH = (canvas.height * imgW) / canvas.width;

        if (i > 0) pdf.addPage();

        pdf.setFontSize(14);
        pdf.setTextColor(30, 30, 30);
        pdf.text(tab === 'summary' ? 'Summary' : tab, margin, 18);

        const titleH = 22;
        pdf.addImage(imgData, 'JPEG', margin, titleH, imgW, imgH);
        let left = imgH - (pageHeight - margin - titleH);
        while (left > 0) {
          const usable = pageHeight - 2 * margin;
          pdf.addPage();
          pdf.addImage(imgData, 'JPEG', margin, -(imgH - left) + margin, imgW, imgH);
          left -= usable;
        }
      }

      setActiveTab(currentTab);
      pdf.save(`DM-Dashboard-${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err) {
      alert('Error exporting PDF: ' + err.message);
    } finally {
      setIsExporting(false);
    }
  };

  // --- Summary stats ---

  const summaryStats = useMemo(() => {
    if (!projects) return null;
    return STATUS_FIELDS.map(({ key, label }) => {
      let good = 0, attention = 0, bad = 0, none = 0;
      const goodProjects = [], attentionProjects = [], badProjects = [];

      summaryProjectNames.forEach(name => {
        const status = normalizeStatus(projects[name][key]);
        if (!status) { none++; return; }
        if (status.label === 'Good') { good++; goodProjects.push(name); }
        else if (status.label === 'Bad') { bad++; badProjects.push(name); }
        else { attention++; attentionProjects.push(name); }
      });

      const total = summaryProjectNames.length;
      return { label, good, attention, bad, none, total, goodProjects, attentionProjects, badProjects };
    });
  }, [projects, summaryProjectNames]);

  // --- Upload screen ---

  if (!projects) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-purple-100">
        <input type="file" id="csv-upload" className="hidden" accept=".csv" onChange={(e) => { handleFileUpload(e); setMenuOpen(false); }} />
        <nav className="bg-white shadow-md sticky top-0 z-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center gap-2">
                <Users className="h-6 w-6 text-indigo-600" />
                <span className="text-xl font-bold text-gray-800">DM Dashboard</span>
              </div>
              <div className="hidden md:block">
                <button onClick={() => document.getElementById('csv-upload').click()} className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition flex items-center gap-2">
                  <Upload className="h-4 w-4" /> Cargar CSV
                </button>
              </div>
              <button className="md:hidden p-2 rounded-md text-gray-600 hover:bg-gray-100" onClick={() => setMenuOpen(!menuOpen)}>
                {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>
          {menuOpen && (
            <div className="md:hidden border-t bg-white px-4 py-3">
              <button onClick={() => document.getElementById('csv-upload').click()} className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition flex items-center justify-center gap-2">
                <Upload className="h-4 w-4" /> Cargar CSV
              </button>
            </div>
          )}
        </nav>
        <div className="flex flex-col items-center justify-center px-4 py-24 sm:py-32 text-center">
          <div className="max-w-2xl">
            <h1 className="text-4xl sm:text-5xl font-extrabold text-gray-900 mb-4">DM Dashboard</h1>
            <p className="text-lg sm:text-xl text-gray-600 mb-10">Delivery Managers — Project Status</p>
            <button onClick={() => document.getElementById('csv-upload').click()} className="inline-flex items-center gap-3 px-8 py-4 bg-indigo-600 text-white rounded-xl text-lg font-semibold hover:bg-indigo-700 shadow-lg hover:shadow-xl transition-all">
              <Upload className="h-6 w-6" /> Cargar CSV
            </button>
            <p className="mt-4 text-sm text-gray-500">Sube tu archivo CSV de proyectos DM</p>
          </div>
        </div>
      </div>
    );
  }

  // --- Dashboard ---

  const renderSummary = () => (
    <div className="space-y-6">
      {/* DM filter */}
      <div className="flex items-center gap-3">
        <div className="relative" ref={dmDropdownRef}>
          <button
            onClick={() => setDmDropdownOpen(!dmDropdownOpen)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 shadow-sm"
          >
            <Filter className="h-4 w-4 text-gray-500" />
            DM: {dmFilter === 'all' ? 'All' : dmFilter}
            <ChevronDown className="h-4 w-4 text-gray-400" />
          </button>
          {dmDropdownOpen && (
            <div className="absolute z-20 mt-1 w-56 bg-white border border-gray-200 rounded-lg shadow-lg py-1 max-h-64 overflow-y-auto">
              <button
                onClick={() => { setDmFilter('all'); setDmDropdownOpen(false); }}
                className={`w-full text-left px-4 py-2 text-sm hover:bg-indigo-50 ${dmFilter === 'all' ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-gray-700'}`}
              >
                All DMs
              </button>
              {dmValues.map(dm => (
                <button
                  key={dm}
                  onClick={() => { setDmFilter(dm); setDmDropdownOpen(false); }}
                  className={`w-full text-left px-4 py-2 text-sm hover:bg-indigo-50 ${dmFilter === dm ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-gray-700'}`}
                >
                  {dm}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="text-sm text-gray-500">
          {summaryProjectNames.length} project{summaryProjectNames.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Summary table */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-xl font-bold mb-4">Global Summary</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-100">
              <tr>
                <th className="px-4 py-3 text-left">Metric</th>
                <th className="px-4 py-3 text-center">🟢 Good</th>
                <th className="px-4 py-3 text-center">🟡 Attention</th>
                <th className="px-4 py-3 text-center">🔴 Bad</th>
                <th className="px-4 py-3 text-center">Overall</th>
              </tr>
            </thead>
            <tbody>
              {summaryStats.map((row, idx) => {
                const overallColor = row.bad === 0 && row.attention === 0
                  ? 'bg-green-100 text-green-800'
                  : row.bad > row.good
                    ? 'bg-red-100 text-red-800'
                    : 'bg-yellow-100 text-yellow-800';
                const overallText = row.bad === 0 && row.attention === 0
                  ? 'ALL GOOD ✓'
                  : row.bad > row.good
                    ? 'NEEDS ATTENTION ✗'
                    : 'MIXED';
                return (
                  <tr key={idx} className="border-b hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium">{row.label}</td>
                    <td className="px-4 py-3 text-center group relative">
                      <span className="font-semibold text-green-700">{row.good}</span>
                      <span className="text-gray-400">/{row.total}</span>
                      {row.goodProjects.length > 0 && (
                        <div className="hidden group-hover:block absolute z-10 bg-gray-900 text-white text-xs rounded p-2 -mt-2 left-1/2 transform -translate-x-1/2 w-56 max-h-48 overflow-y-auto">
                          <div className="font-semibold mb-1 text-green-400">Good:</div>
                          {row.goodProjects.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center group relative">
                      <span className="font-semibold text-yellow-700">{row.attention}</span>
                      <span className="text-gray-400">/{row.total}</span>
                      {row.attentionProjects.length > 0 && (
                        <div className="hidden group-hover:block absolute z-10 bg-gray-900 text-white text-xs rounded p-2 -mt-2 left-1/2 transform -translate-x-1/2 w-56 max-h-48 overflow-y-auto">
                          <div className="font-semibold mb-1 text-yellow-400">Attention:</div>
                          {row.attentionProjects.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center group relative">
                      <span className="font-semibold text-red-700">{row.bad}</span>
                      <span className="text-gray-400">/{row.total}</span>
                      {row.badProjects.length > 0 && (
                        <div className="hidden group-hover:block absolute z-10 bg-gray-900 text-white text-xs rounded p-2 -mt-2 left-1/2 transform -translate-x-1/2 w-56 max-h-48 overflow-y-auto">
                          <div className="font-semibold mb-1 text-red-400">Bad:</div>
                          {row.badProjects.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${overallColor}`}>{overallText}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* All projects overview */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-xl font-bold mb-4">All Projects</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-100">
              <tr>
                <th className="px-3 py-2 text-left">Project</th>
                <th className="px-3 py-2 text-left">Delivery Manager</th>
                {STATUS_FIELDS.map(f => (
                  <th key={f.key} className="px-3 py-2 text-center">{f.label}</th>
                ))}
                <th className="px-3 py-2 text-center">Open Positions</th>
              </tr>
            </thead>
            <tbody>
              {summaryProjectNames.map((name) => {
                const p = projects[name];
                return (
                  <tr key={name} className="border-b hover:bg-indigo-50 cursor-pointer" onClick={() => setActiveTab(name)}>
                    <td className="px-3 py-2 font-medium text-indigo-700 flex items-center gap-1">
                      {name} <ChevronRight className="h-3 w-3 text-gray-400" />
                    </td>
                    <td className="px-3 py-2 text-gray-700">{p['Delivery Manager'] || '—'}</td>
                    {STATUS_FIELDS.map(f => (
                      <td key={f.key} className="px-3 py-2 text-center">
                        <StatusBadge raw={p[f.key]} size="sm" />
                      </td>
                    ))}
                    <td className="px-3 py-2 text-center text-gray-700">{(p['OPEN POSITIONS'] || '').trim() || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Projects that need attention */}
      {(() => {
        const badProjects = summaryProjectNames.filter(name => {
          const p = projects[name];
          return STATUS_FIELDS.some(f => {
            const s = normalizeStatus(p[f.key]);
            return s && s.label === 'Bad';
          });
        });
        if (badProjects.length === 0) return null;
        return (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold mb-4 text-red-700">⚠️ Projects Needing Attention</h2>
            <div className="space-y-3">
              {badProjects.map(name => {
                const p = projects[name];
                const badFields = STATUS_FIELDS.filter(f => {
                  const s = normalizeStatus(p[f.key]);
                  return s && s.label === 'Bad';
                }).map(f => f.label);
                return (
                  <div key={name} className="flex items-center justify-between p-3 bg-red-50 rounded border border-red-200 cursor-pointer hover:bg-red-100 transition" onClick={() => setActiveTab(name)}>
                    <div>
                      <span className="font-semibold">{name}</span>
                      <span className="text-gray-500 text-sm ml-2">— {p['Delivery Manager'] || 'No DM'}</span>
                    </div>
                    <div className="flex gap-2">
                      {badFields.map(f => (
                        <span key={f} className="px-2 py-0.5 bg-red-100 text-red-800 rounded-full text-xs font-semibold">{f}</span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );

  const renderProject = (name) => {
    const p = projects[name];
    if (!p) return <div className="text-gray-500">Project not found</div>;

    const comments = (p['Comments'] || '').trim();
    const historicalComments = (p['Historical Comments'] || '').trim();
    const openPositions = (p['OPEN POSITIONS'] || '').trim();

    return (
      <div className="space-y-6">
        {/* Header card */}
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">{name}</h2>
              <p className="text-gray-600 mt-1">
                <span className="font-medium">Delivery Manager:</span> {p['Delivery Manager'] || '—'}
              </p>
              {p['Company'] && <p className="text-gray-500 text-sm mt-1">Company: {p['Company']}</p>}
              {p['Stakeholder'] && <p className="text-gray-500 text-sm">Stakeholder: {p['Stakeholder']}</p>}
            </div>
          </div>
        </div>

        {/* Status grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {STATUS_FIELDS.map(({ key, label }) => {
            const status = normalizeStatus(p[key]);
            const bgColor = !status ? 'bg-white' : status.label === 'Good' ? 'bg-green-50 border-green-200' : status.label === 'Bad' ? 'bg-red-50 border-red-200' : 'bg-yellow-50 border-yellow-200';
            return (
              <div key={key} className={`rounded-lg shadow border p-4 text-center ${bgColor}`}>
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{label}</div>
                <StatusBadge raw={p[key]} size="lg" />
                <div className="mt-2"><StatusPill raw={p[key]} /></div>
              </div>
            );
          })}
        </div>

        {/* Open positions */}
        {openPositions && openPositions !== '0' && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg shadow p-5">
            <h3 className="text-lg font-bold text-blue-800 mb-2">📋 Open Positions</h3>
            <p className="text-blue-900 text-lg font-semibold">{openPositions}</p>
            {p['Recruitment status'] && (
              <p className="text-blue-700 text-sm mt-2">Recruitment status: {p['Recruitment status']}</p>
            )}
          </div>
        )}

        {/* Latest comments */}
        {comments && (
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-bold mb-3">📝 Latest Comments</h3>
            <div className="prose prose-sm max-w-none text-gray-700 whitespace-pre-wrap leading-relaxed">
              {comments}
            </div>
          </div>
        )}

        {/* Historical comments */}
        {historicalComments && (
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-bold mb-3">📜 Historical Comments</h3>
            <div className="max-h-96 overflow-y-auto">
              <div className="prose prose-sm max-w-none text-gray-600 whitespace-pre-wrap leading-relaxed text-xs">
                {historicalComments}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white shadow border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Users className="h-6 w-6 text-indigo-600" /> DM Dashboard
            </h1>
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-500 hidden sm:inline">{allProjectNames.length} projects</span>
              <button onClick={() => { setProjects(null); setAllProjectNames([]); setMenuOpen(false); }} className="px-4 py-2 bg-indigo-600 text-white rounded text-sm hover:bg-indigo-700 flex items-center gap-2">
                <Upload className="h-4 w-4" /> Cargar nuevo CSV
              </button>
              <button onClick={exportToPDF} disabled={isExporting} className="px-4 py-2 bg-green-600 text-white rounded text-sm hover:bg-green-700 disabled:bg-gray-400 flex items-center gap-2">
                {isExporting ? 'Exportando...' : (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                    Exportar PDF
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 mb-2">
            <div className="relative" ref={statusDropdownRef}>
              <button
                onClick={() => setStatusDropdownOpen(!statusDropdownOpen)}
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-50 border border-indigo-200 rounded-lg text-sm font-medium text-indigo-700 hover:bg-indigo-100"
              >
                <Filter className="h-3.5 w-3.5" />
                Status: {statusFilter === 'all' ? 'All' : statusFilter}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {statusDropdownOpen && (
                <div className="absolute z-20 mt-1 w-52 bg-white border border-gray-200 rounded-lg shadow-lg py-1">
                  <button
                    onClick={() => { setStatusFilter('all'); setStatusDropdownOpen(false); setActiveTab('summary'); }}
                    className={`w-full text-left px-4 py-2 text-sm hover:bg-indigo-50 ${statusFilter === 'all' ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-gray-700'}`}
                  >
                    All Statuses
                  </button>
                  {statusValues.map(s => (
                    <button
                      key={s}
                      onClick={() => { setStatusFilter(s); setStatusDropdownOpen(false); setActiveTab('summary'); }}
                      className={`w-full text-left px-4 py-2 text-sm hover:bg-indigo-50 ${statusFilter === s ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-gray-700'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="text-xs text-gray-400">{filteredProjectNames.length} projects</span>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-2">
            <button onClick={() => setActiveTab('summary')} className={`px-4 py-2 rounded-t text-sm font-medium whitespace-nowrap ${activeTab === 'summary' ? 'bg-indigo-500 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}>
              Summary
            </button>
            {filteredProjectNames.map(name => (
              <button key={name} onClick={() => setActiveTab(name)} className={`px-4 py-2 rounded-t text-sm font-medium whitespace-nowrap ${activeTab === name ? 'bg-indigo-500 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}>
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div id="dashboard-content" className="max-w-7xl mx-auto px-4 py-6">
        {activeTab === 'summary' && summaryStats && renderSummary()}
        {activeTab !== 'summary' && renderProject(activeTab)}
      </div>
    </div>
  );
};

export default DMDashboard;
