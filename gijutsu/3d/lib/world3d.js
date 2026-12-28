// アオナギの world3d.js から、人のモデルに必要な layers だけを取り出したもの
import { LAY } from './pipeline.js';
export const layers = (m, o = {}) => { m.layers.set(LAY.MAIN); return m; };
