// Prints the README's results table from bench/results; the site's tests check the README has it.
import { growths, readmeTable } from '../src/growth.ts';

console.log(readmeTable(growths));
