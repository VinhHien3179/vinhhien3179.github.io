(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const source = $('source');
  const result = $('result');
  const configs = {
    json: { title: 'JSON to View', description: 'Từ một đoạn JSON đến cấu trúc rõ ràng. Dán, khám phá và kiểm tra.', label: 'JSON', action: 'Xem JSON', number: '01', sample: JSON.stringify({ project: 'Devdesk', version: 1, active: true, tools: [{ name: 'JSON to View', ready: true }, { name: 'XML to View', ready: true }, { name: 'Decode Base64', formats: ['text', 'image', 'pdf'] }], metadata: { author: 'Vinh Hiển', note: null } }, null, 2) },
    xml: { title: 'XML to View', description: 'Khám phá từng thẻ, thuộc tính và nội dung trong cấu trúc XML.', label: 'XML', action: 'Xem XML', number: '02', sample: '<?xml version="1.0" encoding="UTF-8"?>\n<workspace name="Devdesk">\n  <tools>\n    <tool id="1" ready="true">JSON to View</tool>\n    <tool id="2" ready="true">XML to View</tool>\n    <tool id="3" ready="true">Decode Base64</tool>\n  </tools>\n  <note><![CDATA[Xin chào, Vinh Hiển!]]></note>\n</workspace>' },
    base64: { title: 'Decode Base64', description: 'Giải mã Base64 thành văn bản, hình ảnh hoặc PDF. Xem trước và tải xuống.', label: 'BASE64', action: 'Giải mã Base64', number: '03', sample: 'WGluIGNow6BvLCBWaW5oIEhp4buDbiE=' }
  };
  const states = Object.fromEntries(Object.keys(configs).map(key => [key, { input: '', mode: 'auto', processed: false }]));
  let active = '';
  let downloadUrl = null;
  let copyText = null;
  let renderedNodes = 0;
  const MAX_INPUT = 20 * 1024 * 1024;
  const MAX_NODES = 20000;
  const MAX_DEPTH = 150;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function status(text, kind = '') {
    $('status').textContent = text;
    $('status').className = 'status ' + kind;
  }

  function resetOutput() {
    result.replaceChildren();
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = null;
    copyText = null;
    $('download').hidden = true;
    $('download').removeAttribute('href');
    $('copy').disabled = true;
    $('expand').disabled = true;
    $('collapse').disabled = true;
    $('message').textContent = '';
    $('path').textContent = 'Kết quả sẽ xuất hiện tại đây';
    $('result-info').textContent = 'Chưa có dữ liệu';
    $('view-label').textContent = active === 'base64' ? 'PREVIEW' : 'TREE VIEW';
    status('Sẵn sàng');
  }

  function emptyState() {
    const empty = element('div', 'empty');
    empty.append(element('span', 'empty-icon', active === 'xml' ? '</>' : active === 'base64' ? '64' : '{ }'), element('h3', '', 'Một góc nhìn rõ ràng hơn'), element('p', '', 'Dán dữ liệu vào khung đầu vào\nhoặc chọn “Dùng mẫu” để bắt đầu.'));
    result.append(empty);
  }

  function updateCount() {
    $('char-count').textContent = source.value.length.toLocaleString('vi-VN') + ' ký tự';
  }

  function switchTool() {
    const key = location.hash.slice(1);
    const next = Object.hasOwn(configs, key) ? key : 'json';
    if (active === next) return;
    if (active) {
      states[active].input = source.value;
      states[active].mode = $('decode-type').value;
    }
    active = next;
    const config = configs[active];
    document.querySelectorAll('[data-tool]').forEach(link => {
      const selected = link.dataset.tool === active;
      link.classList.toggle('active', selected);
      if (selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    $('tool-title').replaceChildren(document.createTextNode(config.title), element('span', '', '.'));
    $('breadcrumb').textContent = config.title;
    $('tool-description').textContent = config.description;
    $('tool-number').textContent = config.number + ' / 03';
    $('source-label').textContent = config.label;
    $('run').replaceChildren(document.createTextNode(config.action), element('span', '', '→'));
    $('decode-options').hidden = active !== 'base64';
    $('tree-actions').hidden = active === 'base64';
    source.placeholder = active === 'base64' ? 'Dán Base64 hoặc data:…;base64,… tại đây…' : 'Dán ' + config.label + ' tại đây…';
    source.value = states[active].input;
    $('decode-type').value = states[active].mode;
    document.title = config.title + ' — Devdesk';
    updateCount();
    resetOutput();
    if (states[active].processed && source.value.trim()) process();
    else emptyState();
  }

  function guardTree(depth) {
    if (depth > MAX_DEPTH) throw new Error('Cấu trúc quá sâu (tối đa 150 cấp). Vui lòng chia nhỏ dữ liệu.');
    if (++renderedNodes > MAX_NODES) throw new Error('Cấu trúc vượt quá 20.000 nút. Vui lòng chia nhỏ dữ liệu để xem.');
  }

  function branch(label, count, path, depth) {
    const details = element('details');
    details.open = depth < 3;
    const summary = element('summary');
    summary.append(element('span', 'key', label), element('span', 'count', count));
    summary.addEventListener('click', () => { $('path').textContent = path; });
    details.append(summary);
    return details;
  }

  function jsonTree(value, key = 'object', path = '$', depth = 0) {
    guardTree(depth);
    if (value !== null && typeof value === 'object') {
      const array = Array.isArray(value);
      const entries = Object.entries(value);
      const node = branch(key, array ? '[' + entries.length + ']' : '{' + entries.length + '}', path, depth);
      for (const [childKey, child] of entries) {
        const childPath = path + (array ? '[' + childKey + ']' : '[' + JSON.stringify(childKey) + ']');
        node.append(jsonTree(child, childKey, childPath, depth + 1));
      }
      return node;
    }
    const leaf = element('div', 'leaf');
    const type = value === null ? 'null' : typeof value;
    leaf.append(element('span', 'key', key + ' : '), element('span', type, JSON.stringify(value)));
    leaf.title = path;
    leaf.addEventListener('click', () => { $('path').textContent = path; });
    return leaf;
  }

  function xmlTree(node, path = '', depth = 0) {
    guardTree(depth);
    if (node.nodeType !== Node.ELEMENT_NODE) {
      const prefix = node.nodeType === Node.CDATA_SECTION_NODE ? '#cdata : ' : node.nodeType === Node.COMMENT_NODE ? '#comment : ' : node.nodeType === Node.PROCESSING_INSTRUCTION_NODE ? '?' + node.nodeName + ' : ' : '#text : ';
      return element('div', 'leaf string', prefix + node.nodeValue);
    }
    const currentPath = path || '/' + node.nodeName;
    const children = [...node.childNodes].filter(child => child.nodeType !== Node.TEXT_NODE || child.nodeValue.trim());
    const details = branch('<' + node.nodeName + '>', children.length + ' nút', currentPath, depth);
    for (const attr of node.attributes) {
      guardTree(depth + 1);
      details.append(element('div', 'leaf attribute', '@' + attr.name + ' : ' + JSON.stringify(attr.value)));
    }
    const counts = new Map();
    for (const child of children) {
      const index = (counts.get(child.nodeName) || 0) + 1;
      counts.set(child.nodeName, index);
      details.append(xmlTree(child, currentPath + '/' + child.nodeName + '[' + index + ']', depth + 1));
    }
    return details;
  }

  function offerDownload(blob, name) {
    downloadUrl = URL.createObjectURL(blob);
    $('download').href = downloadUrl;
    $('download').download = name;
    $('download').hidden = false;
  }

  function decodeBase64(input) {
    let payload = input.trim();
    if (/^data:/i.test(payload)) {
      const match = /^data:([^,]*),([\s\S]*)$/i.exec(payload);
      if (!match || !/;base64$/i.test(match[1])) throw new Error('Data URL phải có định dạng data:…;base64,…');
      payload = match[2];
    }
    payload = payload.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!payload || !/^[A-Za-z0-9+/]*={0,2}$/.test(payload) || payload.length % 4 === 1 || (payload.includes('=') && payload.length % 4 !== 0)) {
      throw new Error('Base64 không hợp lệ. Kiểm tra ký tự và dấu = ở cuối chuỗi.');
    }
    payload = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    let binary;
    try { binary = atob(payload); } catch { throw new Error('Không thể giải mã chuỗi Base64 này.'); }
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const starts = (...signature) => signature.every((value, index) => bytes[index] === value);
    let mime = '';
    if (binary.startsWith('%PDF-')) mime = 'application/pdf';
    else if (starts(137, 80, 78, 71, 13, 10, 26, 10)) mime = 'image/png';
    else if (starts(255, 216, 255)) mime = 'image/jpeg';
    else if (/^GIF8[79]a/.test(binary)) mime = 'image/gif';
    else if (binary.startsWith('RIFF') && binary.slice(8, 12) === 'WEBP') mime = 'image/webp';
    else if (binary.startsWith('BM')) mime = 'image/bmp';
    else if (starts(0, 0, 1, 0)) mime = 'image/x-icon';
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* Binary content is not UTF-8. */ }
    if (!mime && text && /^(?:\s*<\?xml[^>]*\?>)?\s*<svg[\s>]/i.test(text)) {
      const svg = new DOMParser().parseFromString(text, 'image/svg+xml');
      if (svg.documentElement.localName === 'svg' && !svg.querySelector('parsererror')) mime = 'image/svg+xml';
    }
    const mode = $('decode-type').value;
    if (mode === 'pdf' && mime !== 'application/pdf') throw new Error('Dữ liệu không có chữ ký PDF (%PDF-).');
    if (mode === 'image' && !mime.startsWith('image/')) throw new Error('Không nhận diện được ảnh. Hỗ trợ PNG, JPEG, GIF, WebP, BMP, ICO và SVG.');
    if (mode === 'text' || (!mime && text !== undefined && !/[\u0000-\u0008\u000e-\u001f]/.test(text))) {
      if (text === undefined) throw new Error('Dữ liệu không phải văn bản UTF-8 hợp lệ. Hãy chọn Tự nhận diện.');
      mime = 'text/plain';
      copyText = text;
      result.append(element('pre', 'decoded-text', text));
    } else if (!mime) {
      mime = 'application/octet-stream';
      result.append(element('p', 'file-note', 'Đã giải mã thành dữ liệu nhị phân. Định dạng này chưa hỗ trợ xem trước; bạn có thể tải file bên dưới.'));
    }
    const extensions = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/svg+xml': 'svg', 'text/plain': 'txt' };
    offerDownload(new Blob([bytes], { type: mime }), 'decoded.' + (extensions[mime] || 'bin'));
    if (mime.startsWith('image/')) {
      const img = element('img', 'image-preview');
      img.alt = 'Hình ảnh được giải mã từ Base64';
      img.onerror = () => { $('message').textContent = 'Không thể hiển thị ảnh. File có thể bị hỏng hoặc trình duyệt không hỗ trợ; bạn vẫn có thể tải xuống.'; };
      img.src = downloadUrl;
      result.append(img);
    } else if (mime === 'application/pdf') {
      const frame = element('iframe', 'pdf-preview');
      frame.title = 'Xem trước PDF đã giải mã';
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.src = downloadUrl;
      result.append(frame, element('p', 'file-note', 'Nếu trình duyệt không hiển thị PDF, chọn Tải xuống để mở bằng ứng dụng đọc PDF.'));
    }
    $('path').textContent = mime;
    $('result-info').textContent = bytes.length.toLocaleString('vi-VN') + ' bytes · ' + (extensions[mime] || 'binary').toUpperCase();
    $('view-label').textContent = mime === 'text/plain' ? 'TEXT VIEW' : 'FILE PREVIEW';
  }

  function process() {
    resetOutput();
    states[active].processed = true;
    const input = source.value.trim();
    if (!input) { emptyState(); $('message').textContent = 'Vui lòng dán dữ liệu hoặc chọn Dùng mẫu.'; return; }
    try {
      if (source.value.length > MAX_INPUT) throw new Error('Đầu vào vượt quá 20 MB ký tự. Vui lòng chia nhỏ dữ liệu.');
      renderedNodes = 0;
      if (active === 'base64') decodeBase64(input);
      else {
        const tree = element('div', 'tree');
        if (active === 'json') {
          let data;
          try { data = JSON.parse(input); } catch (error) { throw new Error('JSON không hợp lệ: ' + error.message); }
          tree.append(jsonTree(data, Array.isArray(data) ? 'array' : data !== null && typeof data === 'object' ? 'object' : 'value'));
          copyText = JSON.stringify(data, null, 2);
          $('path').textContent = '$';
        } else {
          // DTD/entity declarations are unnecessary for viewing and can expand excessively.
          if (/<!DOCTYPE|<!ENTITY/i.test(input)) throw new Error('Không hỗ trợ DOCTYPE/ENTITY. Hãy bỏ khai báo DTD trước khi xem XML.');
          const doc = new DOMParser().parseFromString(input, 'application/xml');
          const error = doc.querySelector('parsererror');
          if (error) throw new Error('XML không hợp lệ: ' + error.textContent.slice(0, 450));
          tree.append(xmlTree(doc.documentElement));
          copyText = new XMLSerializer().serializeToString(doc);
          $('path').textContent = '/' + doc.documentElement.nodeName;
        }
        result.append(tree);
        offerDownload(new Blob([copyText], { type: active === 'json' ? 'application/json' : 'application/xml' }), 'formatted.' + active);
        $('expand').disabled = false;
        $('collapse').disabled = false;
        $('result-info').textContent = renderedNodes.toLocaleString('vi-VN') + ' nút · Hợp lệ';
      }
      $('copy').disabled = copyText === null;
      status('Hoàn tất', 'success');
    } catch (error) {
      resetOutput();
      emptyState();
      status('Có lỗi', 'error');
      $('message').textContent = error.message;
    }
  }

  source.addEventListener('input', () => {
    states[active].input = source.value;
    states[active].processed = false;
    updateCount();
    resetOutput();
    emptyState();
  });
  source.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); process(); }
  });
  $('run').addEventListener('click', process);
  $('sample').addEventListener('click', () => { source.value = configs[active].sample; states[active].input = source.value; updateCount(); process(); });
  $('clear').addEventListener('click', () => { source.value = ''; source.dispatchEvent(new Event('input')); source.focus(); });
  $('decode-type').addEventListener('change', () => { states[active].mode = $('decode-type').value; if (source.value.trim()) process(); });
  $('expand').addEventListener('click', () => result.querySelectorAll('details').forEach(node => { node.open = true; }));
  $('collapse').addEventListener('click', () => result.querySelectorAll('details').forEach(node => { node.open = false; }));
  $('copy').addEventListener('click', async () => {
    if (copyText === null) return;
    try { await navigator.clipboard.writeText(copyText); $('message').textContent = 'Đã sao chép kết quả.'; }
    catch { $('message').textContent = 'Trình duyệt không cho phép sao chép. Bạn có thể chọn nội dung hoặc tải file kết quả.'; }
  });
  window.addEventListener('hashchange', switchTool);
  switchTool();
})();
