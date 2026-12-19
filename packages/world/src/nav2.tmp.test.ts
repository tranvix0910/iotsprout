import { it } from "vitest";
import { maze, mazeOpenings } from "./sandboxes";
it("m", () => { const m = maze({cells:16, seed:5, goal:"center"}); const o = mazeOpenings(m,16,0.18);
 for (const [i,j] of [[0,1],[0,2],[1,2],[0,3]]) process.stderr.write(`(${i},${j}) E${o.east(i,j)?"o":"#"} S${o.south(i,j)?"o":"#"} N${j>0&&o.south(i,j-1)?"o":"#"}\n`); });
