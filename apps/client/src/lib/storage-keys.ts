// Settings used to be kept under the project's earlier names (okoc.*, then usurp.*). Copy them
// to fkfc.* once, before anything reads them, so returning players keep their device id (and
// with it their seat), name and sound setting. Remove this once old keys are long gone.
for (const storage of [localStorage, sessionStorage]) {
  for (const prefix of ['okoc', 'usurp']) {
    for (const key of ['device', 'name', 'sound', 'session', 'watch']) {
      const old = storage.getItem(`${prefix}.${key}`);
      if (old === null) continue;
      if (storage.getItem(`fkfc.${key}`) === null) storage.setItem(`fkfc.${key}`, old);
      storage.removeItem(`${prefix}.${key}`);
    }
  }
}
