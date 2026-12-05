export function createLatest() {
  let current = 0;
  return () => {
    const mine = ++current;
    return () => mine === current;
  };
}
