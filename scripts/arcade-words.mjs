import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import wordList from "word-list";
import { fits, letters } from "../arcade/puzzles/logic.ts";
const dictionary = readFileSync(wordList, "utf8").trim().toUpperCase().split(/\r?\n/);
const entries = dictionary.filter(
  (word) =>
    word.length === 5 || (word.length >= 3 && word.length <= 7 && letters.some((rack) => fits(word, rack)))
);
mkdirSync(".build", { recursive: true });
writeFileSync(".build/ngg-words.txt", entries.join(" "));
