import { GlassButton } from './liquid-glass/glass-button'
import { GlassTabs } from './liquid-glass/glass-tabs'
import './glass-demo.css'

export function GlassAction({ className, children, ...props }) {
  return (
    <GlassButton
      {...props}
      material="tinted"
      pull={false}
      className={`demo-glass-action ${className}`}
    >
      <span className="demo-action-content">{children}</span>
    </GlassButton>
  )
}

export function GlassTabStrip({ mobile = false, tabs, value, onSelect }) {
  return (
    <GlassTabs
      aria-label="画面を切り替える"
      className="demo-tabs"
      highlightClassName="demo-tab-highlight"
      value={tabs.some(({ id }) => id === value) ? value : null}
      onValueChange={onSelect}
      options={tabs.map(({ id, label, mobileLabel, count }) => ({
        value: id,
        label: <>
          {mobile ? mobileLabel || label : label}
          {count > 0 && <span className="demo-tab-count">{count}</span>}
        </>,
      }))}
    />
  )
}

export function GlassNavigation({ mobile = false, ...props }) {
  return (
    <nav
      className={`demo-navigation${mobile ? ' demo-navigation-mobile' : ''}`}
      aria-label={mobile ? '主要メニュー' : 'メインメニュー'}
    >
      <GlassTabStrip mobile={mobile} {...props} />
    </nav>
  )
}
