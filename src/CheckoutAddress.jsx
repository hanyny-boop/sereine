import React from 'react'
import {translate as uiText,useLanguage} from './i18n'
import './checkout-address.css'

export default function CheckoutAddress({fields, errors, region, onChange, onRegionChange, areaPicker, savedAddress}) {
  const vi=useLanguage()==='vi'
  const hasExtra=React.useRef(Boolean(fields.unit||fields.district||fields.postalCode))
  const local = region === 'hcm'
  const international = region === 'international'

  function field(name, label, {autoComplete, required = false, wide = false} = {}) {
    const id = `checkout-address-${name}`
    const error = errors[name] || (name === 'street' ? errors.addressLength : undefined)
    return <label className={wide ? 'checkout-address-wide' : undefined} htmlFor={id}>
      <span>{uiText(label)}{!required && !['unit','district','postalCode'].includes(name) && <small className="checkout-address-optional">{uiText('Optional')}</small>}</span>
      <input
        id={id}
        name={name}
        value={fields[name]}
        autoComplete={autoComplete}
        required={required}
        maxLength={name === 'postalCode' ? 20 : 160}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={event => onChange(name, event.target.value)}
      />
      {error && <small className="field-error" id={`${id}-error`}>{uiText(error)}</small>}
    </label>
  }

  return <section className="checkout-address" aria-labelledby="checkout-address-heading">
    <h2 id="checkout-address-heading">{uiText('Delivery address')}</h2>
    <label htmlFor="checkout-delivery-region">
      {uiText('Delivery area')}
      <select id="checkout-delivery-region" value={region} onChange={event => onRegionChange(event.target.value)}>
        <option value="hcm">{uiText('Ho Chi Minh City · Free delivery')}</option>
        <option value="domestic">{uiText('Other areas in Vietnam')}</option>
        <option value="international">{uiText('International destination')}</option>
      </select>
    </label>
    {savedAddress && <details className="checkout-saved-address">
      <summary>{uiText('View previously saved address')}</summary>
      <p>{savedAddress}</p>
    </details>}
    <div className="checkout-address-grid">
      {field('street', 'House number and street', {
        autoComplete: 'shipping address-line1', required: true, wide: true,
      })}
      {areaPicker||<>{field('ward', international ? 'District or locality' : 'Ward / commune', {
        autoComplete: 'shipping address-level3', required: !international,
      })}
      {local
        ? <div className="checkout-address-fixed">
            <span>{uiText('City / province')}</span>
            <span>{uiText('Ho Chi Minh City')}</span>
          </div>
        : field('city', 'City / province', {autoComplete: 'shipping address-level1', required: true})}</>}
      {international&&field('country', 'Country', {autoComplete: 'shipping country-name', required: true})}
    </div>
    <details className="checkout-extra" open={hasExtra.current||undefined}>
      <summary>{vi?'Bổ sung địa chỉ':'Additional address details'} <small>{uiText('Optional')}</small></summary>
      <div className="checkout-address-grid">
      {field('unit', 'Apartment, floor or building', {
        autoComplete: 'shipping address-line2', wide: true,
      })}
      {!international&&field('district','District (for carrier rates)', {autoComplete:'shipping address-level2'})}
      {field('postalCode', 'Postal code', {autoComplete: 'shipping postal-code'})}
      </div>
    </details>
  </section>
}
