export interface JSONParts {version:1;parts:string[]}
export function encodeJSONParts(value:unknown,budget?:number):JSONParts;
export function createJSONPartsDecoder():{push(text:string):void;finish():unknown};
export function decodeJSONParts(bundle:JSONParts):unknown;
