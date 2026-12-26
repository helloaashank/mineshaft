import { useState } from 'react'
import styles from './mcCheckbox.module.css'

/** Checkbox widget drawn with CSS only (no Minecraft sprites) with a label */
const McCheckbox = ({ checked, disabled, label, hint, onChange }: { checked: boolean, disabled?: boolean, label: string, hint?: string, onChange: (checked: boolean) => void }) => {
  const [hover, setHover] = useState(false)
  return (
    <label
      className={`${styles.checkbox} ${disabled ? styles.disabled : ''}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={hint}
    >
      <input type='checkbox' checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span className={`${styles.checkboxBox} ${checked ? styles.checked : ''} ${hover && !disabled ? styles.hover : ''}`} />
      <span className={styles.checkboxLabel}>{label}</span>
    </label>
  )
}

export default McCheckbox
