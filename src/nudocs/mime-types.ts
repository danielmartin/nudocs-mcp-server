import { Mime } from 'mime/lite'
import otherTypes from 'mime/types/other.js'
import standardTypes from 'mime/types/standard.js'

const mime = new Mime(standardTypes, otherTypes)
mime.define(
  {
    'text/org': ['org'],
    'text/x-latex': ['latex'],
    'text/x-rst': ['rst'],
    'text/textile': ['textile'],
    'text/x-wiki': ['wiki'],
    'text/asciidoc': ['adoc', 'asciidoc'],
  },
  true,
)

const supportedInputMimeTypes = [
  'text/markdown',
  'text/x-markdown',
  'text/html',
  'application/xhtml+xml',
  'application/x-latex',
  'text/x-latex',
  'text/x-rst',
  'text/org',
  'text/textile',
  'application/docbook+xml',
  'application/epub+zip',
  'text/x-wiki',
  'application/x-ipynb+json',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.text-template',
  'application/vnd.sun.xml.writer',
  'application/vnd.sun.xml.writer.template',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-word.document.macroEnabled.12',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
  'application/vnd.ms-word.template.macroEnabled.12',
  'application/rtf',
  'text/rtf',
  'text/plain',
  'application/pdf',
]

const supportedOutputMimeTypes = [
  'text/markdown',
  'text/x-markdown',
  'text/html',
  'application/xhtml+xml',
  'application/x-latex',
  'text/x-latex',
  'application/pdf',
  'text/x-rst',
  'text/org',
  'text/textile',
  'application/docbook+xml',
  'application/epub+zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/rtf',
  'text/plain',
  'text/x-wiki',
  'text/asciidoc',
  'application/x-ipynb+json',
  'application/msword',
]

export { mime, supportedInputMimeTypes, supportedOutputMimeTypes }
