import {readFileSync} from 'node:fs'
import {solve} from './engine.mjs'
const jobs=JSON.parse(readFileSync(0,'utf8'))
console.log(JSON.stringify(jobs.map(j=>solve(j.rows,j.fixed).curve)))
