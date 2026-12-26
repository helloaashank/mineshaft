# Mineshaft React

React UI components extracted from the Mineshaft project.

```bash
pnpm i mineshaft-react
```

## Usage

```jsx
import { Scoreboard } from 'mineshaft-react'

const App = () => {
  return (
    <Scoreboard
      open
      title="Scoreboard"
      items={[
        { name: 'Player 1', value: 10 },
        { name: 'Player 2', value: 20 },
        { name: 'Player 3', value: 30 },
      ]}
    />
  )
}
```