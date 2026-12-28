import { checkWin } from '../worker/index.js';
import assert from 'node:assert';
assert.equal(checkWin(['車','馬','包','兵','兵']).score,3);
assert.equal(checkWin(['將','士','象','卒','卒']).score,5); // 4 + 全黑1
assert.equal(checkWin(['帥','仕','相','將','兵']),null); // 帥仕相+將兵 不是對子
assert.equal(checkWin(['俥','傌','炮','帥','將']).score,6); // 特殊對子
assert.equal(checkWin(['兵','兵','兵','兵','兵']).score,11); // 10+全紅
assert.equal(checkWin(['兵','兵','卒','卒','卒']).score,4);
assert.equal(checkWin(['帥','將','兵','兵','兵']).score,6);
assert.equal(checkWin(['車','車','馬','馬','包']),null);
console.log('rules ok');
