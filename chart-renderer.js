/**
 * chart-renderer.js — Canvas 图表绘制
 * 纯浏览器端，通过 <script src="chart-renderer.js"> 加载
 * 绘制柱状图和趋势线图，输出 PNG 图片数据
 */

function renderBarChart(data, options, callback) {
  if (!data || data.length === 0) {
    if (callback) callback(new Uint8Array(0));
    return;
  }
  var opts = options || {};
  var w = opts.width || 600;
  var h = opts.height || 360;
  var title = opts.title || '';
  var barColor = opts.barColor || '#0071e3';
  var dpr = 2;
  var canvas = document.createElement('canvas');
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  var ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  var pad = { top: 40, right: 20, bottom: 50, left: 50 };
  var chartW = w - pad.left - pad.right;
  var chartH = h - pad.top - pad.bottom;
  if (title) {
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 24);
  }
  var maxVal = 0;
  data.forEach(function(d) { if (d.value > maxVal) maxVal = d.value; });
  if (maxVal === 0) maxVal = 1;
  var barW = Math.min(40, chartW / data.length * 0.6);
  var gap = chartW / data.length;
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 1;
  for (var i = 0; i <= 4; i++) {
    var y = pad.top + chartH - (chartH * i / 4);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    ctx.fillStyle = '#888888';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(maxVal * i / 4) + '', pad.left - 5, y + 4);
  }
  data.forEach(function(d, idx) {
    var x = pad.left + gap * idx + (gap - barW) / 2;
    var barH = (d.value / maxVal) * chartH;
    var y = pad.top + chartH - barH;
    ctx.fillStyle = barColor;
    ctx.fillRect(x, y, barW, barH);
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(d.value + '', x + barW / 2, y - 6);
    ctx.fillStyle = '#666666';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    var label = d.label.length > 6 ? d.label.slice(0, 6) + '..' : d.label;
    ctx.fillText(label, x + barW / 2, pad.top + chartH + 16);
  });
  canvas.toBlob(function(blob) {
    if (!blob) { if (callback) callback(new Uint8Array(0)); return; }
    var reader = new FileReader();
    reader.onloadend = function() { if (callback) callback(new Uint8Array(reader.result)); };
    reader.readAsArrayBuffer(blob);
  }, 'image/png');
}

function renderLineChart(data, options, callback) {
  if (!data || data.length === 0) {
    if (callback) callback(new Uint8Array(0));
    return;
  }
  var opts = options || {};
  var w = opts.width || 600;
  var h = opts.height || 360;
  var title = opts.title || '';
  var lineColor = opts.lineColor || '#34c759';
  var dpr = 2;
  var canvas = document.createElement('canvas');
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  var ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  var pad = { top: 40, right: 30, bottom: 50, left: 50 };
  var chartW = w - pad.left - pad.right;
  var chartH = h - pad.top - pad.bottom;
  if (title) {
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 24);
  }
  var maxVal = 100;
  data.forEach(function(d) { if (d.value > maxVal) maxVal = Math.ceil(d.value / 10) * 10; });
  if (maxVal === 0) maxVal = 100;
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 1;
  for (var i = 0; i <= 4; i++) {
    var y = pad.top + chartH - (chartH * i / 4);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    ctx.fillStyle = '#888888';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(maxVal * i / 4) + '%', pad.left - 5, y + 4);
  }
  var points = [];
  data.forEach(function(d, idx) {
    var x = pad.left + chartW * idx / (data.length - 1 || 1);
    var y = pad.top + chartH - (d.value / maxVal) * chartH;
    points.push({ x: x, y: y, label: d.label, value: d.value });
  });
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  points.forEach(function(p, idx) {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  points.forEach(function(p) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.stroke();
  });
  points.forEach(function(p) {
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.value + '%', p.x, p.y - 12);
  });
  points.forEach(function(p) {
    ctx.fillStyle = '#666666';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, p.x, pad.top + chartH + 16);
  });
  canvas.toBlob(function(blob) {
    if (!blob) { if (callback) callback(new Uint8Array(0)); return; }
    var reader = new FileReader();
    reader.onloadend = function() { if (callback) callback(new Uint8Array(reader.result)); };
    reader.readAsArrayBuffer(blob);
  }, 'image/png');
}

window.renderBarChart = renderBarChart;
window.renderLineChart = renderLineChart;
