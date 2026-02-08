import React, { useState, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Upload, Calendar, TrendingUp, TrendingDown, AlertCircle, Info, Menu, X } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const KPIDashboard = () => {
  const [csvData, setCsvData] = useState(null);
  const [dateRange, setDateRange] = useState(60);
  const [activeTab, setActiveTab] = useState('global');
  const [rawData, setRawData] = useState([]);
  const [allProjects, setAllProjects] = useState([]);
  const [projectIssues, setProjectIssues] = useState({});
  const [isExporting, setIsExporting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedTrend, setExpandedTrend] = useState(null);

  const exportToPDF = async () => {
    setIsExporting(true);

    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;

      // Guardar tab actual
      const currentTab = activeTab;
      const tabsToExport = ['global', ...allProjects];

      for (let i = 0; i < tabsToExport.length; i++) {
        const tab = tabsToExport[i];
        const tabName = tab === 'global' ? 'Global Summary' : tab;

        // Cambiar a la tab
        setActiveTab(tab);

        // Esperar a que se renderice y los gráficos de Recharts terminen
        await new Promise(resolve => setTimeout(resolve, 1500));

        // Capturar el contenido
        const element = document.getElementById('dashboard-content');
        if (!element) continue;

        const canvas = await html2canvas(element, {
          scale: 1,
          useCORS: true,
          logging: false,
          backgroundColor: '#f9fafb',
          scrollY: -window.scrollY,
          windowHeight: element.scrollHeight
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.85);
        const imgWidth = pageWidth - 2 * margin;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;

        // Cada tab empieza en nueva página (excepto la primera)
        if (i > 0) {
          pdf.addPage();
        }

        // Título del tab en la primera página
        const titleHeight = 25;
        pdf.setFontSize(16);
        pdf.setTextColor(30, 30, 30);
        pdf.text(tabName, margin, 20);

        // Posicionar imagen debajo del título
        const usableFirstPage = pageHeight - margin - titleHeight;
        let position = titleHeight;

        pdf.addImage(imgData, 'JPEG', margin, position, imgWidth, imgHeight);
        let heightLeft = imgHeight - usableFirstPage;

        // Páginas de continuación (sin título)
        while (heightLeft > 0) {
          const usablePage = pageHeight - 2 * margin;
          position = -(imgHeight - heightLeft) + margin;
          pdf.addPage();
          pdf.addImage(imgData, 'JPEG', margin, position, imgWidth, imgHeight);
          heightLeft -= usablePage;
        }
      }

      // Restaurar tab original
      setActiveTab(currentTab);

      // Descargar PDF
      pdf.save(`KPI-Dashboard-${new Date().toISOString().split('T')[0]}.pdf`);

    } catch (error) {
      console.error('Error al exportar PDF:', error);
      alert('Error al generar el PDF: ' + error.message);
    } finally {
      setIsExporting(false);
    }
  };

  const parseCSV = (text) => {
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length < 2) return [];
    
    const parseCSVLine = (line) => {
      const result = [];
      let current = '';
      let inQuotes = false;
      
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      result.push(current.trim());
      return result;
    };
    
    const headers = parseCSVLine(lines[0]).map(h => h.replace(/"/g, ''));
    const data = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = parseCSVLine(lines[i]);
      const row = {};
      headers.forEach((header, index) => {
        row[header] = values[index] ? values[index].replace(/"/g, '') : '';
      });
      row._lineNumber = i + 1;
      data.push(row);
    }
    
    return data;
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      const parsed = parseCSV(text);
      setRawData(parsed);
      processData(parsed, dateRange);
    };
    reader.readAsText(file);
  };

  const parseDateRange = (dateStr) => {
    if (!dateStr) return null;
    
    let startStr = dateStr.trim();
    if (startStr.includes('→')) {
      startStr = startStr.split('→')[0].trim();
    }
    
    let date = null;
    
    if (startStr.includes('/')) {
      const parts = startStr.split('/');
      if (parts.length === 3) {
        let day = parseInt(parts[0]);
        let month = parseInt(parts[1]);
        let year = parseInt(parts[2]);
        
        if (year < 100) {
          year = year <= 50 ? 2000 + year : 1900 + year;
        }
        
        if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2000) {
          date = new Date(year, month - 1, day);
        }
      }
    }
    
    if (date && !isNaN(date.getTime())) {
      return date;
    }
    
    return null;
  };

  const processData = (data, days) => {
    const actualToday = new Date();
    actualToday.setHours(23, 59, 59, 999);
    
    const oneYearAgo = new Date(actualToday);
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    oneYearAgo.setHours(0, 0, 0, 0);
    
    const cutoffDate = new Date(actualToday);
    cutoffDate.setDate(cutoffDate.getDate() - days);
    cutoffDate.setHours(0, 0, 0, 0);

    const uniqueProjects = [...new Set(data.map(row => row.Project).filter(p => p && p.trim() && isNaN(p)))];
    setAllProjects(uniqueProjects);

    const projectData = {};
    const issues = {};

    uniqueProjects.forEach(project => {
      const projectRows = data.filter(row => row.Project === project);
      
      let validSprints = 0;
      let outOfRangeSprints = 0;
      let invalidDateSprints = 0;
      let tooOldSprints = 0;
      const errorLines = [];

      projectRows.forEach(row => {
        const lineNumber = row._lineNumber;
        const dateStr = row['Sprint Start/End Date'];
        
        if (!dateStr) {
          invalidDateSprints++;
          errorLines.push({ line: lineNumber, reason: 'Fecha vacía', original: '(vacío)' });
          return;
        }

        const sprintDate = parseDateRange(dateStr);
        
        if (!sprintDate || isNaN(sprintDate.getTime())) {
          invalidDateSprints++;
          errorLines.push({ line: lineNumber, reason: 'Formato inválido', original: dateStr });
          return;
        }

        if (sprintDate < oneYearAgo) {
          tooOldSprints++;
          return;
        }

        if (sprintDate < cutoffDate) {
          outOfRangeSprints++;
          return;
        }

        if (sprintDate > actualToday) {
          outOfRangeSprints++;
          return;
        }

        validSprints++;
        
        if (!projectData[project]) {
          projectData[project] = [];
        }

        const d = sprintDate.getDate().toString().padStart(2, '0');
        const m = (sprintDate.getMonth() + 1).toString().padStart(2, '0');
        const y = sprintDate.getFullYear();
        const displayDate = `${d}/${m}/${y}`;

        const parseValue = (value) => {
          if (!value || value === '') return null;
          let cleaned = value.toString().trim();
          if (cleaned.includes('%')) {
            cleaned = cleaned.replace('%', '').replace(',', '.');
            const parsed = parseFloat(cleaned);
            return isNaN(parsed) ? null : parsed;
          }
          cleaned = cleaned.replace(',', '.');
          const parsed = parseFloat(cleaned);
          return isNaN(parsed) ? null : parsed;
        };

        const sprintData = {
          sprintStart: displayDate,
          sprintDate: sprintDate,
          codeSmells: parseValue(row['Code smells (sum)']),
          criticalBugs: parseValue(row['Critical Bugs']),
          openBugs: parseValue(row['Open Bugs']),
          sprintPercent: parseValue(row['Sprint %']),
          teamMood: parseValue(row['Team Mood']),
          testCoverage: parseValue(row['Test Coverage']),
        };

        const metricsWithData = [
          sprintData.codeSmells !== null,
          sprintData.criticalBugs !== null,
          sprintData.openBugs !== null,
          sprintData.sprintPercent !== null && sprintData.sprintPercent !== 0,
          sprintData.teamMood !== null,
          sprintData.testCoverage !== null
        ].filter(v => v === true).length;

        sprintData.isIncomplete = metricsWithData < 4;
        sprintData.metricsCount = metricsWithData;
        
        projectData[project].push(sprintData);
      });

      if (validSprints === 0) {
        const reasons = [];
        if (invalidDateSprints > 0) reasons.push(`${invalidDateSprints} fechas inválidas`);
        if (tooOldSprints > 0) reasons.push(`${tooOldSprints} más antiguos de 1 año`);
        if (outOfRangeSprints > 0) reasons.push(`${outOfRangeSprints} fuera del rango`);

        issues[project] = {
          hasData: false,
          totalRows: projectRows.length,
          validSprints: 0,
          invalidDateSprints,
          outOfRangeSprints,
          tooOldSprints,
          reasons,
          errorLines
        };
      } else {
        issues[project] = {
          hasData: true,
          validSprints,
          invalidDateSprints,
          outOfRangeSprints,
          tooOldSprints
        };
      }
    });

    Object.keys(projectData).forEach(project => {
      projectData[project].sort((a, b) => a.sprintDate - b.sprintDate);
    });

    setCsvData(projectData);
    setProjectIssues(issues);
    setActiveTab('global');
  };

  const handleDateRangeChange = (e) => {
    const days = parseInt(e.target.value);
    setDateRange(days);
    if (rawData.length > 0) {
      processData(rawData, days);
    }
  };

  const calculateStatus = (metric, oldValue, newValue) => {
    if (oldValue === null || newValue === null) return { text: 'N/A', color: 'bg-gray-200 text-gray-700' };
    const improving = ['codeSmells', 'criticalBugs', 'openBugs'].includes(metric) 
      ? newValue < oldValue 
      : newValue > oldValue;
    if (newValue === oldValue) return { text: 'EQUAL', color: 'bg-yellow-100 text-yellow-800' };
    return improving 
      ? { text: 'GOOD ✓', color: 'bg-green-100 text-green-800' }
      : { text: 'BAD ✗', color: 'bg-red-100 text-red-800' };
  };

  const projectTrends = useMemo(() => {
    if (!csvData) return null;

    const trends = Object.keys(csvData).map(project => {
      const sprints = csvData[project].filter(s => !s.isIncomplete);
      if (sprints.length < 2) return null;

      const last4 = sprints.slice(-4);
      if (last4.length < 2) return null;

      let improvements = 0;
      let declines = 0;
      const improvingMetrics = [];
      const decliningMetrics = [];

      const metrics = ['codeSmells', 'criticalBugs', 'openBugs', 'sprintPercent', 'teamMood', 'testCoverage'];
      const metricNames = {
        codeSmells: 'Code Smells', criticalBugs: 'Critical Bugs', openBugs: 'Open Bugs',
        sprintPercent: 'Sprint %', teamMood: 'Team Mood', testCoverage: 'Test Coverage'
      };
      const metricInfo = {
        codeSmells: { inverse: true },
        criticalBugs: { inverse: true },
        openBugs: { inverse: true },
        sprintPercent: { inverse: false },
        teamMood: { inverse: false },
        testCoverage: { inverse: false }
      };

      metrics.forEach(metric => {
        let metricImp = 0;
        let metricDec = 0;
        for (let i = 1; i < last4.length; i++) {
          const prev = last4[i - 1][metric];
          const curr = last4[i][metric];
          if (prev === null || curr === null) continue;
          const isImproving = metricInfo[metric].inverse ? curr < prev : curr > prev;
          if (isImproving) { improvements++; metricImp++; }
          else if (curr !== prev) { declines++; metricDec++; }
        }
        if (metricImp > 0) improvingMetrics.push(`${metricNames[metric]} (↑${metricImp})`);
        if (metricDec > 0) decliningMetrics.push(`${metricNames[metric]} (↓${metricDec})`);
      });

      return { project, improvements, declines, score: improvements - declines, improvingMetrics, decliningMetrics };
    }).filter(Boolean);

    trends.sort((a, b) => b.score - a.score);
    return { top5Best: trends.slice(0, 5), top5Worst: trends.slice(-5).reverse() };
  }, [csvData]);

  const globalSummary = useMemo(() => {
    if (!csvData) return null;

    const metrics = [
      { key: 'codeSmells', name: 'Code Smells', inverse: true },
      { key: 'criticalBugs', name: 'Critical Bugs', inverse: true },
      { key: 'openBugs', name: 'Open Bugs', inverse: true },
      { key: 'sprintPercent', name: 'Sprint %', inverse: false },
      { key: 'teamMood', name: 'Team Mood', inverse: false },
      { key: 'testCoverage', name: 'Test Coverage', inverse: false }
    ];

    return metrics.map(metric => {
      let improving = 0;
      let declining = 0;
      let equal = 0;
      let totalProjects = 0;
      const improvingProjects = [];
      const decliningProjects = [];
      const equalProjects = [];

      Object.keys(csvData).forEach(project => {
        const sprints = csvData[project];
        if (sprints.length < 2) return;

        let firstValidSprint = null;
        for (let i = 0; i < sprints.length; i++) {
          if (!sprints[i].isIncomplete) {
            firstValidSprint = sprints[i];
            break;
          }
        }

        let lastValidSprint = null;
        for (let i = sprints.length - 1; i >= 0; i--) {
          if (!sprints[i].isIncomplete) {
            lastValidSprint = sprints[i];
            break;
          }
        }

        if (!firstValidSprint || !lastValidSprint || firstValidSprint === lastValidSprint) return;

        const oldValue = firstValidSprint[metric.key];
        const newValue = lastValidSprint[metric.key];
        if (oldValue === null || newValue === null) return;
        
        totalProjects++;
        if (newValue === oldValue) {
          equal++;
          equalProjects.push(project);
        } else {
          const isImproving = metric.inverse ? newValue < oldValue : newValue > oldValue;
          if (isImproving) {
            improving++;
            improvingProjects.push(project);
          } else {
            declining++;
            decliningProjects.push(project);
          }
        }
      });

      const overallStatus = (improving + equal) >= totalProjects / 2
        ? { text: 'GOOD ✓', color: 'bg-green-100 text-green-800' }
        : { text: 'BAD ✗', color: 'bg-red-100 text-red-800' };

      return {
        metric: metric.name,
        improving: `${improving}/${totalProjects}`,
        declining: `${declining}/${totalProjects}`,
        equal: `${equal}/${totalProjects}`,
        improvingProjects,
        decliningProjects,
        equalProjects,
        status: totalProjects > 0 ? overallStatus : { text: 'N/A', color: 'bg-gray-200 text-gray-700' }
      };
    });
  }, [csvData]);

  const renderChart = (project, metricKey, metricName, color) => {
    const sprints = csvData[project];
    const data = sprints.map(s => ({ date: s.sprintStart, value: s[metricKey] })).filter(d => d.value !== null);
    if (data.length === 0) return <div className="text-gray-400 text-center py-8">No hay datos</div>;

    return (
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip />
          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} dot={{ r: 5 }} label={{ position: 'top', fontSize: 11 }} />
        </LineChart>
      </ResponsiveContainer>
    );
  };

  const renderProjectDashboard = (project) => {
    const info = projectIssues[project];
    
    if (!info || !info.hasData) {
      return (
        <div className="bg-yellow-50 border-l-4 border-yellow-400 p-6 flex">
          <AlertCircle className="h-6 w-6 text-yellow-600 mr-3 flex-shrink-0" />
          <div>
            <h3 className="text-lg font-semibold text-yellow-800 mb-3">No hay datos para {project}</h3>
            {info && (
              <div className="bg-white rounded p-4">
                <ul className="text-sm">
                  <li>Total: {info.totalRows}</li>
                  <li>Válidos: {info.validSprints}</li>
                  {info.reasons && info.reasons.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </div>
            )}
          </div>
        </div>
      );
    }

    const sprints = csvData[project];
    if (!sprints || sprints.length === 0) return null;

    const firstSprint = sprints[0];
    const lastSprintInList = sprints[sprints.length - 1];
    
    let lastValidSprint = null;
    for (let i = sprints.length - 1; i >= 0; i--) {
      if (!sprints[i].isIncomplete) {
        lastValidSprint = sprints[i];
        break;
      }
    }

    const getValidSprintForMetric = (metricKey) => {
      for (let i = sprints.length - 1; i >= 0; i--) {
        if (sprints[i][metricKey] !== null && sprints[i][metricKey] !== undefined) {
          return sprints[i];
        }
      }
      return null;
    };

    const sprintForSummary = lastValidSprint || lastSprintInList;
    const lastIsIncomplete = lastSprintInList.isIncomplete === true;

    const metrics = [
      { key: 'codeSmells', name: 'Code Smells', color: '#ef4444' },
      { key: 'criticalBugs', name: 'Critical Bugs', color: '#991b1b' },
      { key: 'openBugs', name: 'Open Bugs', color: '#f97316' },
      { key: 'sprintPercent', name: 'Sprint %', color: '#22c55e' },
      { key: 'teamMood', name: 'Team Mood', color: '#3b82f6' },
      { key: 'testCoverage', name: 'Test Coverage', color: '#86efac' }
    ];

    return (
      <div className="space-y-6">
        {lastIsIncomplete && (
          <div className="bg-orange-50 border-l-4 border-orange-400 p-4">
            <AlertCircle className="inline h-5 w-5 text-orange-600 mr-2" />
            <span className="text-sm text-orange-800">
              <strong>⚠️ Datos incompletos:</strong> Sprint {lastSprintInList.sprintStart} tiene solo {lastSprintInList.metricsCount || 0}/6 métricas. 
              {lastValidSprint && <> Usando {lastValidSprint.sprintStart} para análisis.</>}
            </span>
          </div>
        )}

        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-bold mb-4">Sprint Data</h3>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-100">
                <tr>
                  <th className="px-4 py-2 text-left">Sprint</th>
                  <th className="px-4 py-2 text-right">Code Smells</th>
                  <th className="px-4 py-2 text-right">Critical Bugs</th>
                  <th className="px-4 py-2 text-right">Open Bugs</th>
                  <th className="px-4 py-2 text-right">Sprint %</th>
                  <th className="px-4 py-2 text-right">Team Mood</th>
                  <th className="px-4 py-2 text-right">Test Coverage</th>
                </tr>
              </thead>
              <tbody>
                {sprints.map((sprint, idx) => (
                  <tr key={idx} className={sprint.isIncomplete ? 'bg-orange-50 border-b' : 'border-b'}>
                    <td className="px-4 py-2">
                      {sprint.sprintStart}
                      {sprint.isIncomplete && (
                        <span className="ml-2 text-xs text-orange-600 font-bold">⚠️ {sprint.metricsCount}/6</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">{sprint.codeSmells ?? '-'}</td>
                    <td className="px-4 py-2 text-right">{sprint.criticalBugs ?? '-'}</td>
                    <td className="px-4 py-2 text-right">{sprint.openBugs ?? '-'}</td>
                    <td className="px-4 py-2 text-right">{sprint.sprintPercent !== null ? sprint.sprintPercent.toFixed(1) : '-'}</td>
                    <td className="px-4 py-2 text-right">{sprint.teamMood ?? '-'}</td>
                    <td className="px-4 py-2 text-right">{sprint.testCoverage ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {metrics.map(metric => (
            <div key={metric.key} className="bg-white rounded-lg shadow p-4">
              <h4 className="font-semibold mb-3">{metric.name}</h4>
              {renderChart(project, metric.key, metric.name, metric.color)}
            </div>
          ))}
        </div>

        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-bold mb-4">Summary</h3>
          <table className="w-full text-sm">
            <thead className="bg-blue-50">
              <tr>
                <th className="px-4 py-2 text-left">METRIC</th>
                <th className="px-4 py-2 text-right">Oldest ({firstSprint.sprintStart})</th>
                <th className="px-4 py-2 text-right">Newest ({lastSprintInList.sprintStart})</th>
                {lastIsIncomplete && lastValidSprint && (
                  <th className="px-4 py-2 text-right text-blue-700">Newest with data ({lastValidSprint.sprintStart})</th>
                )}
                <th className="px-4 py-2 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map(metric => {
                const oldestValue = firstSprint[metric.key];
                const newestRawValue = lastSprintInList[metric.key];
                const newestValidValue = lastValidSprint ? lastValidSprint[metric.key] : null;
                const compareValue = lastIsIncomplete && lastValidSprint ? newestValidValue : newestRawValue;
                const status = calculateStatus(metric.key, oldestValue, compareValue);

                return (
                  <tr key={metric.key} className="border-b">
                    <td className="px-4 py-2 font-medium">{metric.name}</td>
                    <td className="px-4 py-2 text-right">
                      {oldestValue !== null
                        ? (metric.key === 'sprintPercent' ? oldestValue.toFixed(1) : oldestValue)
                        : 'N/A'
                      }
                    </td>
                    <td className={`px-4 py-2 text-right ${lastIsIncomplete ? 'text-gray-400' : ''}`}>
                      {newestRawValue !== null
                        ? (metric.key === 'sprintPercent' ? newestRawValue.toFixed(1) : newestRawValue)
                        : '-'
                      }
                    </td>
                    {lastIsIncomplete && lastValidSprint && (
                      <td className="px-4 py-2 text-right font-medium text-blue-700">
                        {newestValidValue !== null
                          ? (metric.key === 'sprintPercent' ? newestValidValue.toFixed(1) : newestValidValue)
                          : 'N/A'
                        }
                      </td>
                    )}
                    <td className="px-4 py-2 text-center">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${status.color}`}>
                        {status.text}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  if (!csvData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
        <input type="file" id="csv-upload" className="hidden" accept=".csv" onChange={(e) => { handleFileUpload(e); setMenuOpen(false); }} />

        {/* Navbar */}
        <nav className="bg-white shadow-md sticky top-0 z-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-6 w-6 text-blue-600" />
                <span className="text-xl font-bold text-gray-800">KPIs Dashboard</span>
              </div>
              {/* Desktop: botón visible */}
              <div className="hidden md:block">
                <button
                  onClick={() => document.getElementById('csv-upload').click()}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition flex items-center gap-2"
                >
                  <Upload className="h-4 w-4" />
                  Cargar CSV
                </button>
              </div>
              {/* Móvil: hamburguesa */}
              <button
                className="md:hidden p-2 rounded-md text-gray-600 hover:bg-gray-100"
                onClick={() => setMenuOpen(!menuOpen)}
              >
                {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>
          {/* Menú móvil desplegable */}
          {menuOpen && (
            <div className="md:hidden border-t bg-white">
              <div className="px-4 py-3">
                <button
                  onClick={() => document.getElementById('csv-upload').click()}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition flex items-center justify-center gap-2"
                >
                  <Upload className="h-4 w-4" />
                  Cargar CSV
                </button>
              </div>
            </div>
          )}
        </nav>

        {/* Hero Section */}
        <div className="flex flex-col items-center justify-center px-4 py-24 sm:py-32 text-center">
          <div className="max-w-2xl">
            <h1 className="text-4xl sm:text-5xl font-extrabold text-gray-900 mb-4">
              KPIs Dashboard
            </h1>
            <p className="text-lg sm:text-xl text-gray-600 mb-10">
              Automotive Projects
            </p>
            <button
              onClick={() => document.getElementById('csv-upload').click()}
              className="inline-flex items-center gap-3 px-8 py-4 bg-blue-600 text-white rounded-xl text-lg font-semibold hover:bg-blue-700 shadow-lg hover:shadow-xl transition-all"
            >
              <Upload className="h-6 w-6" />
              Cargar CSV
            </button>
            <p className="mt-4 text-sm text-gray-500">Sube tu archivo CSV para visualizar los KPIs</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white shadow border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-2xl font-bold">KPI Dashboard</h1>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-gray-500" />
                <select value={dateRange} onChange={handleDateRangeChange} className="border rounded px-3 py-1 text-sm">
                  <option value={60}>2 meses</option>
                  <option value={120}>4 meses</option>
                  <option value={180}>6 meses</option>
                  <option value={365}>12 meses</option>
                </select>
              </div>
              <button
                onClick={() => { setCsvData(null); setRawData([]); setAllProjects([]); setProjectIssues({}); setMenuOpen(false); }}
                className="px-4 py-2 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 flex items-center gap-2"
              >
                <Upload className="h-4 w-4" />
                Cargar nuevo CSV
              </button>
              <button 
                onClick={exportToPDF}
                disabled={isExporting}
                className="px-4 py-2 bg-green-600 text-white rounded text-sm hover:bg-green-700 disabled:bg-gray-400 flex items-center gap-2"
              >
                {isExporting ? (
                  <>Exportando...</>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Exportar Reporte
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-2">
            <button onClick={() => setActiveTab('global')} className={`px-4 py-2 rounded-t text-sm font-medium ${activeTab === 'global' ? 'bg-blue-500 text-white' : 'bg-gray-100'}`}>
              Global
            </button>
            {allProjects.map(project => (
              <button key={project} onClick={() => setActiveTab(project)} className={`px-4 py-2 rounded-t text-sm font-medium ${activeTab === project ? 'bg-blue-500 text-white' : 'bg-gray-100'}`}>
                {project}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div id="dashboard-content" className="max-w-7xl mx-auto px-4 py-6">
        {activeTab === 'global' && globalSummary && projectTrends && (
          <div className="space-y-6">
            <div className="bg-white rounded-lg shadow p-6">
              <h2 className="text-xl font-bold mb-4">Global Summary</h2>
              <table className="w-full">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="px-4 py-3 text-left">METRIC</th>
                    <th className="px-4 py-3 text-center">Improving</th>
                    <th className="px-4 py-3 text-center">Equal</th>
                    <th className="px-4 py-3 text-center">Declining</th>
                    <th className="px-4 py-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {globalSummary.map((row, idx) => (
                    <tr key={idx} className="border-b">
                      <td className="px-4 py-3 font-medium">{row.metric}</td>
                      <td className="px-4 py-3 text-center group relative">
                        <TrendingUp className="inline h-4 w-4 text-green-600 mr-1" />
                        {row.improving}
                        {row.improvingProjects.length > 0 && (
                          <div className="hidden group-hover:block absolute z-10 bg-gray-900 text-white text-xs rounded p-2 -mt-2 left-1/2 transform -translate-x-1/2 w-48">
                            <div className="font-semibold mb-1">Mejorando:</div>
                            {row.improvingProjects.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center group relative">
                        <span className="text-gray-600">=</span> {row.equal}
                        {row.equalProjects.length > 0 && (
                          <div className="hidden group-hover:block absolute z-10 bg-gray-900 text-white text-xs rounded p-2 -mt-2 left-1/2 transform -translate-x-1/2 w-48">
                            <div className="font-semibold mb-1">Sin cambios:</div>
                            {row.equalProjects.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center group relative">
                        <TrendingDown className="inline h-4 w-4 text-red-600 mr-1" />
                        {row.declining}
                        {row.decliningProjects.length > 0 && (
                          <div className="hidden group-hover:block absolute z-10 bg-gray-900 text-white text-xs rounded p-2 -mt-2 left-1/2 transform -translate-x-1/2 w-48">
                            <div className="font-semibold mb-1">Empeorando:</div>
                            {row.decliningProjects.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-4 py-1 rounded-full text-sm font-semibold ${row.status.color}`}>
                          {row.status.text}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-lg shadow p-6">
                <h3 className="text-lg font-bold mb-4 text-green-700">🏆 Top 5 - Mejor Tendencia</h3>
                <p className="text-sm text-gray-600 mb-3">Últimos 4 sprints</p>
                <div className="space-y-2">
                  {projectTrends.top5Best.map((item, idx) => {
                    const key = `best-${item.project}`;
                    const isOpen = expandedTrend === key;
                    return (
                      <div key={idx}>
                        <div
                          className="flex items-center justify-between p-3 bg-green-50 rounded border border-green-200 cursor-pointer hover:bg-green-100 transition"
                          onClick={() => setExpandedTrend(isOpen ? null : key)}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-green-700">#{idx + 1}</span>
                            <span className="font-medium">{item.project}</span>
                          </div>
                          <div className="text-sm">
                            <span className="text-green-600 font-semibold">↑ {item.improvements}</span>
                            <span className="text-gray-400 mx-1">/</span>
                            <span className="text-red-600">↓ {item.declines}</span>
                          </div>
                        </div>
                        {isOpen && (
                          <div className="ml-8 mt-1 mb-2 p-3 bg-white rounded border text-xs space-y-1">
                            {item.improvingMetrics.length > 0 && (
                              <div><span className="text-green-700 font-semibold">Mejorando:</span> {item.improvingMetrics.join(', ')}</div>
                            )}
                            {item.decliningMetrics.length > 0 && (
                              <div><span className="text-red-700 font-semibold">Empeorando:</span> {item.decliningMetrics.join(', ')}</div>
                            )}
                            {item.improvingMetrics.length === 0 && item.decliningMetrics.length === 0 && (
                              <div className="text-gray-500">Sin cambios en métricas</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-lg shadow p-6">
                <h3 className="text-lg font-bold mb-4 text-red-700">⚠️ Top 5 - Necesitan Atención</h3>
                <p className="text-sm text-gray-600 mb-3">Últimos 4 sprints</p>
                <div className="space-y-2">
                  {projectTrends.top5Worst.map((item, idx) => {
                    const key = `worst-${item.project}`;
                    const isOpen = expandedTrend === key;
                    return (
                      <div key={idx}>
                        <div
                          className="flex items-center justify-between p-3 bg-red-50 rounded border border-red-200 cursor-pointer hover:bg-red-100 transition"
                          onClick={() => setExpandedTrend(isOpen ? null : key)}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-red-700">#{idx + 1}</span>
                            <span className="font-medium">{item.project}</span>
                          </div>
                          <div className="text-sm">
                            <span className="text-green-600">↑ {item.improvements}</span>
                            <span className="text-gray-400 mx-1">/</span>
                            <span className="text-red-600 font-semibold">↓ {item.declines}</span>
                          </div>
                        </div>
                        {isOpen && (
                          <div className="ml-8 mt-1 mb-2 p-3 bg-white rounded border text-xs space-y-1">
                            {item.improvingMetrics.length > 0 && (
                              <div><span className="text-green-700 font-semibold">Mejorando:</span> {item.improvingMetrics.join(', ')}</div>
                            )}
                            {item.decliningMetrics.length > 0 && (
                              <div><span className="text-red-700 font-semibold">Empeorando:</span> {item.decliningMetrics.join(', ')}</div>
                            )}
                            {item.improvingMetrics.length === 0 && item.decliningMetrics.length === 0 && (
                              <div className="text-gray-500">Sin cambios en métricas</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab !== 'global' && renderProjectDashboard(activeTab)}
      </div>
    </div>
  );
};

export default KPIDashboard;