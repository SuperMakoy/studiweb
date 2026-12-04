import {groupLibraryFiles,libraryFileType,librarySize,sortLibraryItems} from "../lib/library-view.mjs"
import assert from "node:assert/strict"
const folders=[{id:"f1"},{id:"f2"}],files=[{id:"a",folderId:"f1"},{id:"b",folderId:null},{id:"c",folderId:"missing"},{id:"d",folderId:"f2"},{id:"e"}]
const grouped=groupLibraryFiles(files,folders)
assert.deepEqual(grouped.root.map(x=>x.id),["b","c","e"])
assert.deepEqual(grouped.groups.get("f1").map(x=>x.id),["a"])
assert.deepEqual(grouped.groups.get("f2").map(x=>x.id),["d"])
assert.equal(grouped.root.length+[...grouped.groups.values()].flat().length,files.length)
assert.deepEqual(groupLibraryFiles(files,[]).root,files)
assert.equal(libraryFileType({fileName:"renamed",fileType:"application/pdf"}),"PDF document")
assert.equal(libraryFileType({fileName:"FILE.DOCX"}),"Word document")
assert.equal(libraryFileType({fileName:"a.txt"}),"Text document")
assert.equal(librarySize(0),"0 B")
assert.equal(librarySize(1024),"1 KB")
assert.equal(librarySize(1048576),"1 MB")
assert.equal(librarySize(10485760),"10 MB")
const entries=[{name:"File 10",modified:new Date(1),type:"PDF document",size:20},{name:"File 2",modified:new Date(2),type:"Text document",size:10}]
assert.equal(sortLibraryItems(entries,"name","asc")[0].name,"File 2")
assert.equal(sortLibraryItems(entries,"modified","desc")[0].name,"File 2")
assert.equal(sortLibraryItems(entries,"size","desc")[0].name,"File 10")
assert.equal(sortLibraryItems(entries,"type","asc")[0].name,"File 10")
assert.equal(entries[0].name,"File 10")
console.log("17 file library assertions passed")
