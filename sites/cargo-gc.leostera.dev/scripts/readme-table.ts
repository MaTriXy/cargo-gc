// Prints the README's results tables from bench/results; the site's tests check the README has them.
import { platforms, readmeTables } from '../src/growth.ts';

console.log(readmeTables(platforms));
