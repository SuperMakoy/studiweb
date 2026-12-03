export type CognitiveLevel="Remember"|"Understand"|"Apply"|"Analyze"|"Evaluate"|"Create"
export interface GameQuestion { id:number; options:string[]; correctAnswers:number[]; type:"single"|"multiple"; cognitiveLevel?:CognitiveLevel }
export interface GameState { questions:GameQuestion[]; totalSeconds:number; startedAt:number; deadline:number; index:number; remaining:number; selected:Record<number,number[]>; records:Partial<Record<number,{questionId:number;isCorrect:boolean;timeSpent:number}>>; openedAt:Record<number,number>; points:number; streak:number; finished:boolean }
export type GameAction={type:"tick";now:number}|{type:"previous";index:number;now:number}|{type:"select";index:number;option:number;now:number}|{type:"next";index:number;review:boolean;now:number}
export function createGameState(questions:GameQuestion[],totalSeconds:number,now:number):GameState
export function gameReducer(state:GameState,action:GameAction):GameState
export function summarizeGame(state:GameState):{score:number;cognitiveLevelStats:Record<CognitiveLevel,{total:number;correct:number}>}
