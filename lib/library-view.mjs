export function groupLibraryFiles(files,folders){
 const groups=new Map(folders.map(f=>[f.id,[]])),root=[]
 for(const file of files){const group=groups.get(file.folderId);if(group)group.push(file);else root.push(file)}
 return {root,groups}
}
export function libraryFileType(file){
 const ext=file.fileName.split(".").pop()?.toLowerCase(),mime=(file.fileType||"").toLowerCase()
 if(mime==="application/pdf"||ext==="pdf")return "PDF document"
 if(mime==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"||mime==="application/msword"||ext==="docx"||ext==="doc")return "Word document"
 if(mime==="text/plain"||ext==="txt")return "Text document"
 return "File"
}
export function librarySize(bytes){
 if(!Number.isFinite(bytes)||bytes<0)return "—"
 if(bytes<1024)return bytes+" B"
 if(bytes<1048576)return Number((bytes/1024).toFixed(2))+" KB"
 return Number((bytes/1048576).toFixed(2))+" MB"
}
export function sortLibraryItems(items,key,direction){
 const value=item=>key==="name"?item.name:key==="modified"?item.modified?.getTime?.()??0:key==="type"?item.type:item.size??-1
 return [...items].sort((a,b)=>{
  const x=value(a),y=value(b)
  const order=typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),undefined,{numeric:true,sensitivity:"base"})
  return direction==="desc"?-order:order
 })
}

export function searchLibrary(files,folders,query){
 const term=query.trim().toLowerCase()
 if(!term)return {files,folders}
 const namedFolders=new Set(folders.filter(folder=>folder.name.toLowerCase().includes(term)).map(folder=>folder.id))
 const matches=files.filter(file=>(file.displayName||file.fileName).toLowerCase().includes(term)||file.fileName.toLowerCase().includes(term)||namedFolders.has(file.folderId))
 const visibleFolders=new Set([...namedFolders,...matches.map(file=>file.folderId)])
 return {files:matches,folders:folders.filter(folder=>visibleFolders.has(folder.id))}
}
