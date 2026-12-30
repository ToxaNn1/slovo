// The app icons as Metro's `slovo-app/icons` gives them, each preview a stand-in picture.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const app = require('../../app/app.json');
const list = JSON.parse(readFileSync(join(__dirname, '../..', app.appIcons), 'utf8'));

module.exports = {
  default: list.default,
  icons: list.icons.map(({ id }) => ({ id, preview: { uri: `${id}-preview.png` } })),
};
