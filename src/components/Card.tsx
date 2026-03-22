import type { ReactNode } from 'react'
import './Card.css'

interface CardProps {
  title: string
  children: ReactNode
  className?: string
  icon?: ReactNode
}

export function Card({ title, children, className = '', icon }: CardProps) {
  return (
    <div className={`card ${className}`}>
      <div className="card-header">
        {icon && <span className="card-icon">{icon}</span>}
        <h3>{title}</h3>
      </div>
      <div className="card-content">
        {children}
      </div>
    </div>
  )
}
