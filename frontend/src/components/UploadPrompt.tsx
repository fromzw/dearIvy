import { useRef, useState } from 'react'
import { uploadFiles, type Material } from '../data/library'
import { ACCEPT } from '../lib/extract'
import { Upload } from './Icons'

interface Props {
  files: Material[]
  onClassroom: () => void
}

/** On the pairing screen: get notes ready while the phone is being set up, so they can be opened during focus. */
export function UploadPrompt({ files, onClassroom }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const [warn, setWarn] = useState<string | null>(null)
  const ready = files.filter((m) => m.status === 'ready')
  const reading = files.filter((m) => m.status === 'reading')
  return (
    <div className="upload-prompt">
      <input ref={ref} type="file" hidden multiple accept={ACCEPT}
        onChange={(e) => { if (e.target.files?.length) setWarn(uploadFiles(e.target.files)); e.target.value = '' }} />
      <Upload size={20} />
      <div>
        <strong>{ready.length ? `${ready.length} note${ready.length === 1 ? '' : 's'} ready for focus` : 'Upload your notes before you start'}</strong>
        <p>{reading.length
          ? `Reading ${reading.length === 1 ? reading[0].title : `${reading.length} files`}…`
          : ready.length
            ? 'You can open them from the timer while you focus. Add more any time before you start.'
            : 'Then you can open them while you focus, and Ivy makes study cards from them. PDF, Word, PowerPoint, pictures or text.'}</p>
        {warn && <p className="form-error" role="alert">{warn}</p>}
        <div className="hint-actions">
          <button className="btn btn-accent sm" onClick={() => ref.current?.click()}><Upload size={15} /> {ready.length ? 'Upload more' : 'Upload notes'}</button>
          <button className="link-btn" onClick={onClassroom}>Import from Google Classroom</button>
        </div>
      </div>
    </div>
  )
}
