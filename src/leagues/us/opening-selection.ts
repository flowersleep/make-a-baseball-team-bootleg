import type {Player} from '../../model/types';
import {isPitcher} from '../../league/players';
/** The existing source lineup needs five pitchers and a catcher. The Major
 * active-list pitcher cap remains thirteen; no ratings or positions are changed. */
export function usOpeningSelectionProblem(ids:readonly string[],reserve40:readonly string[],players:Record<string,Player>,activeSize:26|28=26):'count'|'pitchers'|'catcher'|null {
 if(ids.length!==activeSize||new Set(ids).size!==activeSize||ids.some(id=>!reserve40.includes(id)||!players[id]))return 'count';
 const selected=ids.map(id=>players[id]!),pitchers=selected.filter(isPitcher).length;
 if(pitchers<5||pitchers>(activeSize===28?14:13))return 'pitchers';
 if(!selected.some(p=>!isPitcher(p)&&p.position==='C'))return 'catcher';
 return null;
}
