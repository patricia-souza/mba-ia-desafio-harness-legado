// Erro de regra de negócio com o status HTTP e o código que a API devolve.
// Fica no domínio para que services lancem erros sem conhecer a camada http.
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
