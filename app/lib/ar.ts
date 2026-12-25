// Arabic number agreement for counted days ("يوم واحد", "يومين", "3 أيام", "11 يومًا").
export function daysAr(n: number) {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومين";
  if (n >= 3 && n <= 10) return `${n} أيام`;
  return `${n} يومًا`;
}

// Units: "وحدة واحدة", "وحدتين", "3 وحدات", "11 وحدة".
export function unitsAr(n: number) {
  if (n === 1) return "وحدة واحدة";
  if (n === 2) return "وحدتين";
  if (n >= 3 && n <= 10) return `${n} وحدات`;
  return `${n} وحدة`;
}

/** Turns a file name like "biology-lecture_4.pdf" into a readable subject title. */
export function titleFromFile(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

/** Generic Arabic counting: forms = [one, two, few (3-10), many (11+)]. */
export function countAr(n: number, [one, two, few, many]: [string, string, string, string]) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
export const lessonsAr = (n: number) => countAr(n, ["درس واحد", "درسين", "دروس", "درسًا"]);
export const gemsAr = (n: number) => countAr(n, ["جوهرة واحدة", "جوهرتين", "جواهر", "جوهرة"]);
export const hoursAr = (n: number) => countAr(n, ["ساعة", "ساعتين", "ساعات", "ساعة"]);
