import { useState, useCallback } from 'react'

let toastId = 0
const listeners = new Set()
let toasts = []

function notify() {
  listeners.forEach(fn => fn([...toasts]))
}

export function showToastGlobal(message, type = 'success') {
  const id = ++toastId
  toasts = [...toasts, { id, message, type }]
  notify()
  setTimeout(() => {
    toasts = toasts.filter(t => t.id !== id)
    notify()
  }, 3000)
}

export function useToastState() {
  const [list, setList] = useState([])
  useState(() => {
    listeners.add(setList)
    return () => listeners.delete(setList)
  })
  return list
}

export function useToast() {
  const showToast = useCallback((message, type = 'success') => {
    showToastGlobal(message, type)
  }, [])
  return { showToast }
}
