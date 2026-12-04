/**
 * The widget extension's Swift lives in apps/widget, outside this project,
 * where autolinking does not look, so it is added to the fingerprint here
 * (ADR 0062). Its prebuild output is left out by .fingerprintignore.
 *
 * @type {import('@expo/fingerprint').Config}
 */
const config = {
  extraSources: [{ type: 'dir', filePath: '../widget', reasons: ['widgetExtension'] }],
};

module.exports = config;
