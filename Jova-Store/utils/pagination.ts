import { useState } from "react";

/**
 * Splits a list into pages. A different `listKey` (another search, filter or
 * order) starts again on the first page.
 */
export function usePagination<T>(items: T[], pageSize: number, listKey: string) {
  const [chosen, setChosen] = useState({ listKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page =
    chosen.listKey === listKey ? Math.min(chosen.page, pageCount) : 1;
  const start = (page - 1) * pageSize;

  return {
    page,
    pageCount,
    pageItems: items.slice(start, start + pageSize),
    setPage: (next: number) => setChosen({ listKey, page: next }),
  };
}

/** First, last and the pages around the current one: 1 … 4 5 6 … 12. */
export function getPageNumbers(page: number, pageCount: number) {
  const numbers: (number | "gap")[] = [];
  for (let number = 1; number <= pageCount; number += 1) {
    const isShown =
      pageCount <= 5 ||
      number === 1 ||
      number === pageCount ||
      Math.abs(number - page) <= 1;
    if (isShown) numbers.push(number);
    else if (numbers.at(-1) !== "gap") numbers.push("gap");
  }
  return numbers;
}
