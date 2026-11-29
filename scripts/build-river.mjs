import ts from 'typescript';
import {readFile,writeFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/river.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}});
await writeFile(new URL('../public/river.js',import.meta.url),outputText);
