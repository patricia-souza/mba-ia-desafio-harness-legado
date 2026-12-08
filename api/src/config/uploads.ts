import path from 'path'

// Pasta de anexos. Cada cópia do Balcão tem a sua (o `npm run up` informa qual).
export const uploadsConfig = {
  dir: path.resolve(process.env.UPLOAD_DIR || '/tmp/balcao/uploads'),
}
