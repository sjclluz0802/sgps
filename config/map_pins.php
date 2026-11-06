<?php
/*
  Location pins (for the Directions button).

  Reads map_lat / map_lng from a request and checks they are inside the
  Savannah Green Plains area. Returns [lat, lng], [null, null] when the pin
  was cleared or not sent, or false when the values are invalid.

  The browser already snaps the pin to the nearest road; the box below is
  the subdivision boundary from map.osm plus a small margin.
*/

const SGPS_PIN_BOUNDS = [
  'min_lat' => 15.1440, 'max_lat' => 15.1545,
  'min_lng' => 120.5465, 'max_lng' => 120.5585
];

function sgpsReadMapPin($rawLat, $rawLng){
  $latEmpty = $rawLat === null || $rawLat === '';
  $lngEmpty = $rawLng === null || $rawLng === '';

  if($latEmpty && $lngEmpty) return [null, null];
  if($latEmpty || $lngEmpty || !is_numeric($rawLat) || !is_numeric($rawLng)) return false;

  $lat = round((float)$rawLat, 7);
  $lng = round((float)$rawLng, 7);

  if(
    $lat < SGPS_PIN_BOUNDS['min_lat'] || $lat > SGPS_PIN_BOUNDS['max_lat'] ||
    $lng < SGPS_PIN_BOUNDS['min_lng'] || $lng > SGPS_PIN_BOUNDS['max_lng']
  ){
    return false;
  }

  return [$lat, $lng];
}
