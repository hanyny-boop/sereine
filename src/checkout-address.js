const fixedCity = 'TP. Hồ Chí Minh'
const fixedCountry = 'Việt Nam'

export const emptyDeliveryAddress = {
  street: '', unit: '', ward: '', district: '', city: '', postalCode: '', country: '',
}

export function formatDeliveryAddress(fields, region) {
  const international = region === 'international'
  return [
    fields.street,
    fields.unit,
    fields.ward,
    fields.district || '',
    region === 'hcm' ? fixedCity : fields.city,
    fields.postalCode,
    international ? fields.country : fixedCountry,
  ].map(value => value.trim()).filter(Boolean).join(', ')
}

export function validateDeliveryAddress(fields, region) {
  const errors = {}
  if (!fields.street.trim()) errors.street = 'Enter the house number and street.'
  if (region !== 'international' && !fields.ward.trim()) errors.ward = 'Enter the ward or commune.'
  if (region !== 'hcm' && !fields.city.trim()) errors.city = 'Enter the city or province.'
  if (region === 'international' && !fields.country.trim()) errors.country = 'Enter the destination country.'
  if (formatDeliveryAddress(fields, region).length > 300) {
    errors.addressLength = 'Keep the combined delivery address within 300 characters.'
  }
  return errors
}
