const runtimeVariables = new Set([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC',
  'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA',
  'LANG', 'LC_ALL', 'LC_CTYPE',
]);

/** @returns {NodeJS.ProcessEnv} */
export function subprocessEnv(source = process.env) {
  const env = Object.fromEntries(Object.entries(source)
    .filter(([name, value]) => runtimeVariables.has(name.toUpperCase()) && value !== undefined));
  const mode = source.NODE_ENV;
  return { ...env, NODE_ENV: mode === 'test' || mode === 'development' ? mode : 'production' };
}
