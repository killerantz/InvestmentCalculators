import { Field, makeStyles } from '@fluentui/react-components'
import { useId } from 'react'

const useStyles = makeStyles({
  field: { minWidth: 0 },
  input: { width: '100%', minWidth: 0 },
})

export type FileFieldProps = {
  label: string
  accept: string
  disabled?: boolean
  onSelect: (file: File) => void
}

export function FileField({
  label,
  accept,
  disabled,
  onSelect,
}: FileFieldProps) {
  const styles = useStyles()
  const inputId = useId()
  return (
    <Field
      className={styles.field}
      label={{ children: label, htmlFor: inputId }}
    >
      <input
        id={inputId}
        className={styles.input}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) onSelect(file)
        }}
      />
    </Field>
  )
}
