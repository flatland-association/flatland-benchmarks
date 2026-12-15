import { describe, expect, test } from 'vitest'
import { isDeadlinePassed, splitArrayIntoChunks } from './utility-functions'

describe('Utility Functions', () => {
  describe('splitArrayIntoChunks', () => {
    const source = [1, 2, 3, 4, 5]

    test('should split array into fixed sized chunks', () => {
      const chunks = splitArrayIntoChunks(source, 2)
      expect(chunks.length).toBe(3)
      expect(chunks[0].length).toBe(2)
      expect(chunks[1].length).toBe(2)
      expect(chunks[2].length).toBe(1)
    })

    test('should preserve original array', () => {
      splitArrayIntoChunks(source, 2)
      expect(source.length).toBe(5)
    })

    test('should return copy of source as one chunk if chunk size is absurd', () => {
      const chunks = splitArrayIntoChunks(source, 0)
      expect(chunks[0]).toEqual(source)
      expect(chunks.length).toBe(1)
      chunks[0][0] = 1337
      expect(source[0]).toBe(1)
    })
  })

  describe('isDeadlinePassed', () => {
    const deadline = '2026-06-30T12:00:00.000Z'

    test('should be false without a deadline', () => {
      expect(isDeadlinePassed(null)).toBe(false)
      expect(isDeadlinePassed(undefined)).toBe(false)
    })

    test('should be false before the deadline', () => {
      expect(isDeadlinePassed(deadline, new Date('2026-06-30T11:59:59.999Z'))).toBe(false)
    })

    test('should be false at the deadline, as the backend checks NOW() > deadline', () => {
      expect(isDeadlinePassed(deadline, new Date(deadline))).toBe(false)
    })

    test('should be true after the deadline', () => {
      expect(isDeadlinePassed(deadline, new Date('2026-06-30T12:00:00.001Z'))).toBe(true)
    })

    test('should compare timestamps with offsets by their instant', () => {
      expect(isDeadlinePassed('2026-06-30T14:00:00+02:00', new Date('2026-06-30T12:00:00.001Z'))).toBe(true)
    })
  })
})
