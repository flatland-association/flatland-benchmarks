import { SubmissionRow } from '@common/interfaces.js'
import { Request } from 'express'
import { JwtPayload } from 'jsonwebtoken'
import { AuthService } from '../services/auth-service.mjs'

/**
 * Who may read what of a submission: only its submitter and admins read the fields below.
 */

/**
 * Fields of a submission that only its submitter and admins may read. Every endpoint returning submission rows
 * passes them through `redactSubmissions`, which sets these fields to `null` for everyone else.
 */
export const SUBMITTER_ONLY_FIELDS = [
  'submission_data_url',
  'code_repository',
  'submitted_by',
  'submitted_by_username',
  'scenario_ids',
] as const satisfies readonly (keyof SubmissionRow)[]

/** Whether the caller is an admin. */
export function isAdmin(req: Request, auth: JwtPayload | null): boolean {
  return !!auth && AuthService.getInstance().authorization(req, auth, ['Admin'])
}

/** Whether the caller submitted the submission. */
export function isSubmitter(auth: JwtPayload | null, submittedBy: string | null | undefined): boolean {
  return !!auth?.sub && submittedBy === auth.sub
}

/** Returns the rows with the submitter-only fields set to `null` where the caller may not read them. */
export function redactSubmissions(req: Request, auth: JwtPayload | null, rows: SubmissionRow[]): SubmissionRow[] {
  if (isAdmin(req, auth)) return rows
  return rows.map((row) => {
    if (isSubmitter(auth, row.submitted_by)) return row
    const redacted = { ...row }
    for (const field of SUBMITTER_ONLY_FIELDS) {
      redacted[field] = null
    }
    return redacted
  })
}
