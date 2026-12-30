import { loadContentOrExit } from "../content/load.ts";
import { validate } from "../content/validate.ts";

const release = process.argv.includes("--release");
const { errors, releaseBlockers, progress } = validate(loadContentOrExit());

console.log(`대본 ${progress.written}/${progress.expected}개 작성, 그중 완성 ${progress.final}개`);
if (errors.length) console.error(`\n오류 ${errors.length}건\n${errors.map((e) => `  - ${e}`).join("\n")}`);
if (releaseBlockers.length) {
  console.log(`\n출시 전 해결할 것 ${releaseBlockers.length}건\n${releaseBlockers.map((e) => `  - ${e}`).join("\n")}`);
}
const failed = errors.length > 0 || (release && releaseBlockers.length > 0);
console.log(failed ? "\n실패" : release ? "\n출시 가능" : "\n통과");
process.exitCode = failed ? 1 : 0;
