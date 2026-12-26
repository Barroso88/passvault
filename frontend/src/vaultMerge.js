// Three-way merge of vault contents, so two devices never overwrite each other's changes.
// `base` is what this device last shared with the server, `local` what it has now, `remote` what the server has.

const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, stable(value[key])]));
  }
  return value;
};

export const sameData = (a, b) => a === b || JSON.stringify(stable(a)) === JSON.stringify(stable(b));

const lastTouched = (record) => Math.max(Number(record?.date) || 0, Number(record?.deletedAt) || 0);

const mergeOne = (base, local, remote) => {
  if (sameData(local, base)) return remote;
  if (sameData(remote, base) || sameData(local, remote)) return local;
  // Changed on both sides: an edit wins over a removal, otherwise the most recent edit wins.
  if (!local) return remote;
  if (!remote) return local;
  return lastTouched(remote) > lastTouched(local) ? remote : local;
};

export const mergeRecords = (base = [], local = [], remote = [], key = 'id') => {
  const index = (records) => new Map(records.map((record) => [record[key], record]));
  const [bases, locals, remotes] = [index(base), index(local), index(remote)];
  const added = remote.filter((record) => !locals.has(record[key]));
  const merged = [...added, ...local]
    .map((record) => mergeOne(bases.get(record[key]), locals.get(record[key]), remotes.get(record[key])))
    .filter(Boolean);
  return sameData(merged, local) ? local : merged;
};

export const mergeVault = (base, local, remote) => {
  const categories = mergeRecords(base.categories, local.categories, remote.categories, 'name');
  const names = new Set(categories.map((category) => category.name));
  const merged = mergeRecords(base.passwords, local.passwords, remote.passwords);
  // An entry filed under a category the other side deleted or renamed goes to "Other" instead of vanishing.
  const isOrphan = (item) => item.category && !names.has(item.category)
    && [...base.categories, ...local.categories, ...remote.categories].some((category) => category.name === item.category);
  const passwords = merged.some(isOrphan) ? merged.map((item) => (isOrphan(item) ? { ...item, category: 'Other' } : item)) : merged;
  return { categories, passwords, cards: mergeRecords(base.cards, local.cards, remote.cards) };
};
