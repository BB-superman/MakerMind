import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { userNamedFileAccess } from '@/lib/files/access/local-file-access'

export function DocumentPreview() {
  const [path,setPath] = useState('')
  const [content,setContent] = useState('')
  useEffect(()=>{
    const open = (event:Event) => setPath((event as CustomEvent<string>).detail)
    window.addEventListener('mm-document',open)
    return ()=>window.removeEventListener('mm-document',open)
  },[])
  useEffect(()=>{
    if (!path) return
    let current = true
    setContent('正在读取…')
    window.api.fs.readFile({filePath:path,access:userNamedFileAccess()}).then(file=>{
      if (current) setContent(file.isBinary ? '文件不是文本格式' : file.content || '空文档')
    }).catch(error=>{if (current) setContent('读取失败：'+String(error))})
    return ()=>{ current=false }
  },[path])
  return <Dialog open={!!path} onOpenChange={open=>{if (!open) setPath('')}}>
    <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-3xl" aria-describedby={undefined}>
      <DialogTitle className="truncate pr-8">{path.split(/[\\/]/).pop()}</DialogTitle>
      <div className="min-h-0 overflow-auto select-text">
        <CommentMarkdown variant="document" content={content}/>
      </div>
    </DialogContent>
  </Dialog>
}
