export function groupLibraryFiles<T extends {folderId?:string|null}>(files:T[],folders:{id:string}[]):{root:T[];groups:Map<string,T[]>}
export function libraryFileType(file:{fileName:string;fileType?:string}):string
export function librarySize(bytes:number):string
export function sortLibraryItems<T extends {name:string;modified?:Date;type:string;size?:number}>(items:T[],key:"name"|"modified"|"type"|"size",direction:"asc"|"desc"):T[]
