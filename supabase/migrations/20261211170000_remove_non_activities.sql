-- Clears earlier Foursquare picks that are schools, offices or buildings rather than things to do.
-- Only api-sourced rows whose saved note names such a category are removed (cascades to their ratings and photos).
delete from public.places
where source = 'api'
  and note ~* '^(language school|high school|elementary school|middle school|primary school|preschool|day ?care|driving school|test prep|tutoring|vocational school|trade school|university|college|office|coworking|co-working|building|residential building|apartment|condo|housing|corporate|business center|bank|dentist|doctor|hospital|clinic|real estate|government|embassy|law office|insurance)[^,]*, popular on foursquare';
