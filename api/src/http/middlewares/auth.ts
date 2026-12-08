import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { httpConfig } from '../../config/http'
import { AppError } from '../../domain/errors'
import type { CurrentUser, Role } from '../../domain/ticket'

// Usuário autenticado de cada requisição, guardado pelo requireAuth.
const authenticated = new WeakMap<Request, CurrentUser>()

// Usuário autenticado pelo requireAuth. Só vale em rota protegida por ele.
export function currentUser(req: Request): CurrentUser {
  const user = authenticated.get(req)
  if (!user) throw new AppError(401, 'unauthorized', 'Token ausente')
  return user
}

export function signToken(user: { id: string; role: string }) {
  return jwt.sign({ sub: user.id, role: user.role }, httpConfig.jwtSecret, { expiresIn: '8h' })
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
  }
  try {
    const payload = jwt.verify(header.slice(7), httpConfig.jwtSecret)
    const claims: jwt.JwtPayload = typeof payload === 'string' ? {} : payload
    authenticated.set(req, { id: claims.sub as string, role: claims.role as Role })
    next()
  } catch {
    return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = authenticated.get(req)
    if (!user || !roles.includes(user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
    }
    next()
  }
}
