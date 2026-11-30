// Regenerates links-data.js from links/*.txt
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'links'), data = {};
if (fs.existsSync(dir)) {
  fs.readdirSync(dir).filter(f => f.endsWith('.txt')).sort().forEach(f => data['links/' + f] = fs.readFileSync(path.join(dir, f), 'utf8'));
}
const out = path.join(__dirname, '..', 'js', 'links-data.js');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, '/* Auto-generated from links/*.txt */\nwindow.UBG_LINKS_DATA = ' + JSON.stringify(data) + ';\n');
console.log('wrote js/links-data.js');
