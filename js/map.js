/*
  SGPS — Subdivision Map
  Loads map.osm, builds the road graph (nodes + weighted edges), named
  destinations (map places, streets, facilities), markers, and route display.
  Uses calculateDistance() and dijkstra() from js/algorithms.js.
*/

// ── MAP & DIJKSTRA ────────────────────────────────────────────────────────
let sgpsMap = null;
let routeLayer = null;

let startMarker = null;
let endMarker = null;

let startNodeId = null;
let endNodeId = null;

let clickMode = 'start';



// ============================================================
// OPENSTREETMAP → SGPS DIJKSTRA GRAPH
// Uses the actual "Savannah Green Plains" boundary polygon
// from map.osm
// ============================================================

let MAP_NODES = [];
let MAP_EDGES = [];
let SGPS_BOUNDARY = null;
let mapGraphReady = false;
let mapGraphLoading = false;
let mapGraphError = '';
let mapGraphLayers = [];
let mapTileErrorShown = false;

// Named destinations
let OSM_PLACES = [];          // named facilities found in map.osm (e.g. the clubhouse)
let STREET_PLACES = [];       // one representative point per named street
let EDGE_ROAD_NAMES = new Map(); // "a-b" edge key → street name, used for "Route via"
let MAP_PLACES = [];          // admin-managed places from the database
let routeDestinations = new Map(); // option value → {name, lat, lng, nodeId, group}
let placeLayers = [];
let startLabelText = '';
let endLabelText = '';


// ============================================================
// CHECK IF A POINT IS INSIDE A POLYGON
// Ray-casting algorithm
// ============================================================

function pointInsidePolygon(lat, lng, polygon) {

    let inside = false;

    for (
        let i = 0, j = polygon.length - 1;
        i < polygon.length;
        j = i++
    ) {

        const yi = polygon[i][0];
        const xi = polygon[i][1];

        const yj = polygon[j][0];
        const xj = polygon[j][1];

        const intersects =
            ((yi > lat) !== (yj > lat)) &&
            (
                lng <
                (xj - xi) *
                (lat - yi) /
                (yj - yi) +
                xi
            );

        if (intersects) {
            inside = !inside;
        }
    }

    return inside;
}


// ============================================================
// LOAD OSM ROAD GRAPH
// ============================================================

async function loadOSMGraph() {

    if(mapGraphLoading) return false;

    mapGraphLoading = true;
    mapGraphReady = false;
    mapGraphError = '';
    MAP_NODES = [];
    MAP_EDGES = [];
    SGPS_BOUNDARY = null;
    OSM_PLACES = [];
    STREET_PLACES = [];
    EDGE_ROAD_NAMES = new Map();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {

        const response = await fetch('map.osm', { signal: controller.signal, cache: 'no-store' });

        if (!response.ok) {
            throw new Error('Could not load map.osm');
        }

        const osmText = await response.text();

        const parser = new DOMParser();

        const xml = parser.parseFromString(
            osmText,
            'text/xml'
        );

        if(xml.querySelector('parsererror')){
            throw new Error('The subdivision road data is not valid XML.');
        }


        // ====================================================
        // 1. READ ALL OSM NODES
        // ====================================================

        const osmNodes = new Map();

        xml.querySelectorAll('node').forEach(node => {

            const id = node.getAttribute('id');

            const lat = parseFloat(
                node.getAttribute('lat')
            );

            const lng = parseFloat(
                node.getAttribute('lon')
            );

            osmNodes.set(id, {
                lat,
                lng
            });

        });


        // ====================================================
        // 2. FIND THE SAVANNAH GREEN PLAINS BOUNDARY
        // ====================================================

        SGPS_BOUNDARY = null;

        xml.querySelectorAll('way').forEach(way => {

            const tags = {};

            way.querySelectorAll('tag').forEach(tag => {

                tags[tag.getAttribute('k')] =
                    tag.getAttribute('v');

            });


            if (
                tags.name === 'Savannah Green Plains' &&
                tags.landuse === 'residential'
            ) {

                const polygon = [];

                way.querySelectorAll('nd').forEach(nd => {

                    const ref =
                        nd.getAttribute('ref');

                    const point =
                        osmNodes.get(ref);

                    if (point) {

                        polygon.push([
                            point.lat,
                            point.lng
                        ]);

                    }

                });


                if (polygon.length >= 3) {

                    SGPS_BOUNDARY = polygon;

                }

            }

        });


        if (!SGPS_BOUNDARY) {

            throw new Error(
                'Savannah Green Plains boundary not found in map.osm'
            );

        }


        // ====================================================
        // 3. READ ROAD WAYS
        // ====================================================

        const roads = [];

        const allowedHighways = [
            'residential',
            'service',
            'living_street',
            'unclassified'
        ];


        xml.querySelectorAll('way').forEach(way => {

            const tags = {};

            way.querySelectorAll('tag').forEach(tag => {

                tags[tag.getAttribute('k')] =
                    tag.getAttribute('v');

            });


            if (!tags.highway) {
                return;
            }


            if (
                !allowedHighways.includes(
                    tags.highway
                )
            ) {
                return;
            }


            const refs = [];

            way.querySelectorAll('nd').forEach(nd => {

                refs.push(
                    nd.getAttribute('ref')
                );

            });


            roads.push({

                osmId: way.getAttribute('id'),

                name:
                    tags.name ||
                    'Unnamed Road',

                highway:
                    tags.highway,

                nodes:
                    refs

            });

        });


        // ====================================================
        // 4. DETERMINE WHICH OSM NODES ARE INSIDE SGPS
        // ====================================================

        const nodeIsInside =
            new Map();


        osmNodes.forEach((point, id) => {

            const inside =
                pointInsidePolygon(
                point.lat,
                point.lng,
                SGPS_BOUNDARY
              );

            nodeIsInside.set(
                id,
                inside
            );

        });


        // ====================================================
        // 5. KEEP ONLY ROAD SEGMENTS INSIDE SGPS
        // ====================================================

        const validSegments = [];

        roads.forEach(road => {

            for (
                let i = 0;
                i < road.nodes.length - 1;
                i++
            ) {

                const firstId =
                    road.nodes[i];

                const secondId =
                    road.nodes[i + 1];


                const first =
                    osmNodes.get(firstId);

                const second =
                    osmNodes.get(secondId);


                if (!first || !second) {
                    continue;
                }


                const firstInside =
                    nodeIsInside.get(firstId);

                const secondInside =
                    nodeIsInside.get(secondId);


                /*
                    Keep the segment only when BOTH
                    endpoints are inside SGPS.

                    This is what removes most roads outside
                    the subdivision.
                */

                if (
                    !firstInside ||
                    !secondInside
                ) {
                    continue;
                }


                validSegments.push({

                    roadName:
                        road.name,

                    firstId,

                    secondId

                });

            }

        });


        // ====================================================
        // 6. FIND ALL NODES USED BY VALID SEGMENTS
        // ====================================================

        const usedNodeIds =
            new Set();


        validSegments.forEach(segment => {

            usedNodeIds.add(
                segment.firstId
            );

            usedNodeIds.add(
                segment.secondId
            );

        });


        // ====================================================
        // 7. DETERMINE STREET NAMES FOR EACH NODE
        // ====================================================

        const nodeRoadNames =
            new Map();


        validSegments.forEach(segment => {

            [
                segment.firstId,
                segment.secondId

            ].forEach(osmNodeId => {

                if (
                    !nodeRoadNames.has(
                        osmNodeId
                    )
                ) {

                    nodeRoadNames.set(
                        osmNodeId,
                        new Set()
                    );

                }


                nodeRoadNames
                    .get(osmNodeId)
                    .add(
                        segment.roadName
                    );

            });

        });


        // ====================================================
        // 8. CALCULATE GRAPH DEGREE
        // ====================================================

        const degree =
            new Map();


        function increaseDegree(id) {

            degree.set(
                id,
                (degree.get(id) || 0) + 1
            );

        }


        validSegments.forEach(segment => {

            increaseDegree(
                segment.firstId
            );

            increaseDegree(
                segment.secondId
            );

        });


        // ====================================================
        // 9. ASSIGN SMALL GRAPH IDs
        // ====================================================

        const sortedIds =
            [...usedNodeIds].sort(
                (a, b) => {

                    const A =
                        osmNodes.get(a);

                    const B =
                        osmNodes.get(b);


                    if (A.lat !== B.lat) {

                        return (
                            A.lat -
                            B.lat
                        );

                    }


                    return (
                        A.lng -
                        B.lng
                    );

                }
            );


        const osmToGraphId =
            new Map();


        sortedIds.forEach(
            (osmId, index) => {

                osmToGraphId.set(
                    osmId,
                    index
                );

            }
        );


        // ====================================================
        // 10. CREATE MAP_NODES
        // ====================================================

        MAP_NODES =
            sortedIds.map(osmId => {

                const point =
                    osmNodes.get(osmId);


                const names =
                    [
                        ...(
                            nodeRoadNames.get(
                                osmId
                            ) || []
                        )
                    ];


                const uniqueNames =
                    [...new Set(names)];


                const namedRoads =
                    uniqueNames.filter(
                        name =>
                            name !==
                            'Unnamed Road'
                    );


                let label =
                    'Unnamed Road';


                if (
                    namedRoads.length >= 2
                ) {

                    label =
                        namedRoads.join(
                            ' - '
                        );

                }

                else if (
                    namedRoads.length === 1
                ) {

                    label =
                        namedRoads[0];


                    if (
                        uniqueNames.includes(
                            'Unnamed Road'
                        )
                    ) {

                        label +=
                            ' - Unnamed Road';

                    }

                }


                const connections =
                    degree.get(osmId) || 0;


                let type =
                    'road';


                // Intersection or road endpoint
                if (
                    connections !== 2 ||
                    uniqueNames.length >= 2
                ) {

                    type =
                        'intersection';

                }


                return [

                    osmToGraphId.get(
                        osmId
                    ),

                    point.lat,

                    point.lng,

                    label,

                    type

                ];

            });


        // ====================================================
        // 11. CREATE MAP_EDGES
        // ====================================================

        const edgeMap =
            new Map();


        validSegments.forEach(segment => {

            const from =
                osmToGraphId.get(
                    segment.firstId
                );

            const to =
                osmToGraphId.get(
                    segment.secondId
                );


            const first =
                osmNodes.get(
                    segment.firstId
                );

            const second =
                osmNodes.get(
                    segment.secondId
                );


            const distance =
                calculateDistance(

                    first.lat,
                    first.lng,

                    second.lat,
                    second.lng

                );


            const key =
                from < to

                    ? `${from}-${to}`

                    : `${to}-${from}`;


            if (!edgeMap.has(key)) {

                edgeMap.set(
                    key,
                    [
                        from,
                        to,
                        distance
                    ]
                );

                EDGE_ROAD_NAMES.set(
                    key,
                    segment.roadName
                );

            }

        });


        MAP_EDGES =
            [...edgeMap.values()];

        // ====================================================
        // 12. NAMED DESTINATIONS FROM OPENSTREETMAP
        // ====================================================
        STREET_PLACES = buildStreetPlaces(validSegments, osmToGraphId);
        OSM_PLACES = readNamedOSMPlaces(xml, osmNodes);

        if(MAP_NODES.length === 0 || MAP_EDGES.length === 0){
            throw new Error('No usable subdivision road network was found.');
        }

        mapGraphReady = true;
        return true;

    }

    catch (error) {
        MAP_NODES = [];
        MAP_EDGES = [];
        SGPS_BOUNDARY = null;
        mapGraphReady = false;

        if(error?.name === 'AbortError'){
            mapGraphError = 'Loading the subdivision road data took too long.';
        } else if(!navigator.onLine){
            mapGraphError = 'The map could not finish loading while the device is offline.';
        } else {
            mapGraphError = error?.message || 'Unable to load subdivision road data.';
        }

        console.error('SGPS map graph load failed:', error);
        return false;
    }

    finally {
        clearTimeout(timeoutId);
        mapGraphLoading = false;
    }

}

// ── HELPER: Find nearest node to a lat/lng ────────────────────────────────
function nearestNode(lat, lng){

  let nearestId = null;
  let nearestDistance = Infinity;

  MAP_NODES.forEach(([id, nodeLat, nodeLng]) => {

    const distance = calculateDistance(
      lat,
      lng,
      nodeLat,
      nodeLng
    );

    if(distance < nearestDistance){

      nearestDistance = distance;
      nearestId = id;

    }

  });

  return {
    id: nearestId,
    distance: nearestDistance
  };
}

// ── SNAP TO THE NEAREST ROAD SEGMENT ─────────────────────────────────────
/*
  Snapping to the nearest graph node (an intersection) can put the route's
  start or end 50–150 m away from the pin. Instead, find the nearest point
  ON a road segment (perpendicular projection of the pin onto each edge),
  so the route starts and ends right beside the pin.

  Returns the projected point, the edge it lies on (a → b), how far along
  the edge it is, and the street name.
*/
function snapToRoad(lat, lng){
  const latScale = 110540;                                   // metres per degree of latitude
  const lngScale = 111320 * Math.cos(lat * Math.PI / 180);   // metres per degree of longitude here
  let best = null;

  MAP_EDGES.forEach(([a, b, weight]) => {
    const A = MAP_NODES[a];
    const B = MAP_NODES[b];
    if(!A || !B) return;

    // Local flat coordinates in metres, with the pin at the origin.
    const ax = (A[2] - lng) * lngScale, ay = (A[1] - lat) * latScale;
    const bx = (B[2] - lng) * lngScale, by = (B[1] - lat) * latScale;
    const dx = bx - ax, dy = by - ay;
    const lengthSq = dx * dx + dy * dy;

    // t = how far along A→B the closest point is (0 = at A, 1 = at B).
    let t = lengthSq > 0 ? -(ax * dx + ay * dy) / lengthSq : 0;
    t = Math.max(0, Math.min(1, t));

    const qx = ax + t * dx, qy = ay + t * dy;
    const distance = Math.sqrt(qx * qx + qy * qy);

    if(!best || distance < best.distance){
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      best = {
        a, b, t, distance,
        lat: A[1] + t * (B[1] - A[1]),
        lng: A[2] + t * (B[2] - A[2]),
        distA: weight * t,          // along the road from A to the snapped point
        distB: weight * (1 - t),    // and from the snapped point to B
        roadName: EDGE_ROAD_NAMES.get(key) || 'Unnamed Road'
      };
    }
  });

  return best;
}

/* "Near Sinclair Street", or "Selected point" when the road has no name. */
function snappedLabel(lat, lng, fallback='Selected point'){
  const snap = snapToRoad(lat, lng);
  return snap && snap.roadName !== 'Unnamed Road' ? 'Near ' + snap.roadName : fallback;
}

// ── NAMED DESTINATIONS ────────────────────────────────────────────────────
// Destinations come from three sources:
//   1. Admin-managed places (gates, facilities, landmarks, block labels)
//   2. Named facilities already in map.osm (e.g. the clubhouse)
//   3. Named streets in map.osm
// Each destination is snapped to its nearest road-graph node, so Dijkstra's
// algorithm runs exactly as it does for a clicked point.
// No destination ever represents an individual home or owner.

const ROUTE_GROUPS = [
  { key: 'gate',     label: 'Gates & Entrances' },
  { key: 'facility', label: 'Facilities' },
  { key: 'landmark', label: 'Landmarks' },
  { key: 'block',    label: 'Blocks' },
  { key: 'street',   label: 'Streets' }
];

function buildStreetPlaces(validSegments, osmToGraphId){
  const byStreet = new Map();

  validSegments.forEach(segment => {
    const name = segment.roadName;
    if(!name || name === 'Unnamed Road') return;
    if(!byStreet.has(name)) byStreet.set(name, new Set());
    byStreet.get(name).add(osmToGraphId.get(segment.firstId));
    byStreet.get(name).add(osmToGraphId.get(segment.secondId));
  });

  const streets = [];

  byStreet.forEach((ids, name) => {
    const nodes = [...ids].map(id => MAP_NODES[id]).filter(Boolean);
    if(nodes.length === 0) return;

    const centerLat = nodes.reduce((sum, n) => sum + n[1], 0) / nodes.length;
    const centerLng = nodes.reduce((sum, n) => sum + n[2], 0) / nodes.length;

    // Use the street's own node closest to its centre as its destination.
    let best = nodes[0];
    let bestDistance = Infinity;
    nodes.forEach(node => {
      const d = calculateDistance(centerLat, centerLng, node[1], node[2]);
      if(d < bestDistance){
        bestDistance = d;
        best = node;
      }
    });

    streets.push({ name, lat: best[1], lng: best[2], nodeId: best[0] });
  });

  return streets.sort((a, b) => a.name.localeCompare(b.name));
}

function readNamedOSMPlaces(xml, osmNodes){
  const places = [];
  const placeTags = ['building', 'amenity', 'leisure', 'shop', 'tourism'];

  const readTags = element => {
    const tags = {};
    element.querySelectorAll('tag').forEach(tag => {
      tags[tag.getAttribute('k')] = tag.getAttribute('v');
    });
    return tags;
  };

  const isPlace = tags =>
    tags.name &&
    !tags.highway &&
    !tags.boundary &&
    tags.landuse !== 'residential' &&
    placeTags.some(key => tags[key]);

  xml.querySelectorAll('way').forEach(way => {
    const tags = readTags(way);
    if(!isPlace(tags)) return;

    const points = [];
    way.querySelectorAll('nd').forEach(nd => {
      const point = osmNodes.get(nd.getAttribute('ref'));
      if(point) points.push(point);
    });
    if(points.length === 0) return;

    const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
    const lng = points.reduce((sum, p) => sum + p.lng, 0) / points.length;

    if(SGPS_BOUNDARY && pointInsidePolygon(lat, lng, SGPS_BOUNDARY)){
      places.push({ name: tags.name, lat, lng });
    }
  });

  xml.querySelectorAll('node').forEach(node => {
    if(!node.querySelector('tag')) return;
    const tags = readTags(node);
    if(!isPlace(tags)) return;

    const lat = parseFloat(node.getAttribute('lat'));
    const lng = parseFloat(node.getAttribute('lon'));

    if(SGPS_BOUNDARY && pointInsidePolygon(lat, lng, SGPS_BOUNDARY)){
      places.push({ name: tags.name, lat, lng });
    }
  });

  return places;
}

async function refreshMapPlaces(){
  try {
    const res = await fetch('api/get_map_places.php');
    const data = await res.json().catch(() => ({}));
    MAP_PLACES = res.ok && data.success && Array.isArray(data.places)
      ? data.places
      : [];
  } catch(err){
    MAP_PLACES = [];
  }

  buildRouteDestinations();
  drawPlaceMarkers();
}

function blockSortValue(name){
  const match = String(name).match(/\d+/);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
}

function buildRouteDestinations(){
  routeDestinations = new Map();
  if(!mapGraphReady) return;

  const usedNames = new Set();

  const add = (value, name, group, lat, lng, nodeId=null) => {
    const resolvedNode = nodeId !== null ? nodeId : nearestNode(lat, lng).id;
    if(resolvedNode === null || resolvedNode === undefined) return;
    usedNames.add(String(name).toLowerCase());
    routeDestinations.set(value, { value, name, group, lat, lng, nodeId: resolvedNode });
  };

  MAP_PLACES
    .filter(place => place.is_active !== false)
    .forEach(place => {
      add(
        'place:' + place.id,
        place.name,
        place.category,
        Number(place.latitude),
        Number(place.longitude)
      );
    });

  OSM_PLACES.forEach((place, index) => {
    if(usedNames.has(String(place.name).toLowerCase())) return;
    add('osm:' + index, place.name, 'facility', place.lat, place.lng);
  });

  STREET_PLACES.forEach(street => {
    add('street:' + street.name, street.name, 'street', street.lat, street.lng, street.nodeId);
  });

  populateRouteSelects();
}

function populateRouteSelects(){
  const groups = ROUTE_GROUPS.map(group => {
    const items = [...routeDestinations.values()]
      .filter(dest => dest.group === group.key)
      .sort((a, b) =>
        group.key === 'block'
          ? blockSortValue(a.name) - blockSortValue(b.name) || a.name.localeCompare(b.name)
          : a.name.localeCompare(b.name)
      );

    if(items.length === 0) return '';

    return `<optgroup label="${escapeHTML(group.label)}">${
      items.map(dest =>
        `<option value="${escapeHTML(dest.value)}">${escapeHTML(dest.name)}</option>`
      ).join('')
    }</optgroup>`;
  }).join('');

  ['route-from', 'route-to'].forEach(id => {
    const select = document.getElementById(id);
    if(!select) return;

    const previous = select.value;
    const placeholder = id === 'route-from'
      ? 'Select starting place...'
      : 'Select destination...';

    select.innerHTML = `<option value="">${placeholder}</option>${groups}`;
    select.disabled = routeDestinations.size === 0;

    if(previous && routeDestinations.has(previous)){
      select.value = previous;
    }
  });
}

function setRouteSelectValue(which, value){
  const select = document.getElementById(which === 'start' ? 'route-from' : 'route-to');
  if(!select) return;
  select.value = value && routeDestinations.has(value) ? value : '';
}

/*
  Small markers by category, so many places don't cover the roads:
    gate     → green circle, entrance icon
    facility → blue circle, building icon
    landmark → gold circle, flag icon
    block    → small text tag, e.g. "B12"
  Start and destination keep the larger teardrop pins.
*/
const PLACE_MARKER_ICONS = { gate: 'log-in', facility: 'home', landmark: 'flag' };
const PLACE_LABEL_ZOOM = 17;   // names of gates/facilities/landmarks show from this zoom
const BLOCK_TAG_ZOOM = 16;     // block tags hide when zoomed out further than this

function blockShortName(name){
  const match = String(name).match(/(\d+[A-Za-z]?)/);
  return match ? 'B' + match[1] : String(name).slice(0, 4);
}

function placeMarkerIcon(dest){
  if(dest.group === 'block'){
    return L.divIcon({
      className: 'place-marker place-marker-block',
      html: `<span class="place-tag">${escapeHTML(blockShortName(dest.name))}</span>`,
      iconSize: [36, 20],
      iconAnchor: [18, 10]
    });
  }
  const group = PLACE_MARKER_ICONS[dest.group] ? dest.group : 'landmark';
  return L.divIcon({
    className: 'place-marker place-marker-' + group,
    html: `<span class="place-dot place-dot-${group}">${icon(PLACE_MARKER_ICONS[group])}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13]
  });
}

/* Names always visible when zoomed in; on hover/tap when zoomed out. */
function refreshPlaceLabels(){
  if(!sgpsMap) return;
  const zoom = sgpsMap.getZoom();
  const container = sgpsMap.getContainer();
  container.classList.toggle('place-zoom-far', zoom < BLOCK_TAG_ZOOM);

  placeLayers.forEach(marker => {
    const permanent = !marker._isBlock && zoom >= PLACE_LABEL_ZOOM;
    if(marker._labelPermanent === permanent && marker.getTooltip()) return;
    marker.unbindTooltip();
    marker.bindTooltip(escapeHTML(marker._placeName), {
      permanent,
      direction: 'bottom',
      offset: [0, marker._isBlock ? 10 : 13],
      className: 'map-place-label'
    });
    marker._labelPermanent = permanent;
    if(permanent) marker.openTooltip();
  });
}

function drawPlaceMarkers(){
  if(!sgpsMap) return;

  placeLayers.forEach(layer => {
    if(sgpsMap.hasLayer(layer)) sgpsMap.removeLayer(layer);
  });
  placeLayers = [];

  routeDestinations.forEach(dest => {
    if(dest.group === 'street') return; // streets are already labelled on the base map
    if(String(dest.value).startsWith('osm:')) return; // places read from map.osm (e.g. the clubhouse) are labelled on the base map too

    const marker = L.marker([dest.lat, dest.lng], {
      icon: placeMarkerIcon(dest),
      keyboard: true,
      title: dest.name,
      zIndexOffset: dest.group === 'block' ? -100 : 0
    }).addTo(sgpsMap);

    marker._placeName = dest.name;
    marker._isBlock = dest.group === 'block';

    marker.on('click', () => {
      handleMapSelection(dest.nodeId, dest.lat, dest.lng, dest.name, dest.value);
    });

    placeLayers.push(marker);
  });

  refreshPlaceLabels();
  if(!sgpsMap._placeLabelZoomHook){
    sgpsMap.on('zoomend', refreshPlaceLabels);
    sgpsMap._placeLabelZoomHook = true;
  }
}

function onRouteSelectChange(which){
  const select = document.getElementById(which === 'start' ? 'route-from' : 'route-to');
  const dest = routeDestinations.get(select?.value || '');
  if(!dest) return;

  setRoutePoint(which, dest.nodeId, dest.lat, dest.lng, dest.name);

  if(startNodeId !== null && endNodeId !== null){
    finishRouteSelection();
  } else {
    clickMode = startNodeId !== null ? 'end' : 'start';
    setInstruction(
      clickMode === 'end'
        ? '🔴 Pick or click your destination'
        : '🟢 Pick or click your starting point',
      clickMode === 'end' ? '#b91c1c' : 'var(--green-mid)'
    );
  }
}

function swapRoutePoints(){
  if(startNodeId === null && endNodeId === null) return;

  const fromValue = document.getElementById('route-from')?.value || '';
  const toValue = document.getElementById('route-to')?.value || '';

  const oldStart = startMarker
    ? { nodeId: startNodeId, latlng: startMarker.getLatLng(), label: startLabelText }
    : null;
  const oldEnd = endMarker
    ? { nodeId: endNodeId, latlng: endMarker.getLatLng(), label: endLabelText }
    : null;

  clearRoute();

  if(oldEnd) setRoutePoint('start', oldEnd.nodeId, oldEnd.latlng.lat, oldEnd.latlng.lng, oldEnd.label);
  if(oldStart) setRoutePoint('end', oldStart.nodeId, oldStart.latlng.lat, oldStart.latlng.lng, oldStart.label);

  setRouteSelectValue('start', toValue);
  setRouteSelectValue('end', fromValue);

  if(startNodeId !== null && endNodeId !== null){
    finishRouteSelection();
  } else {
    clickMode = startNodeId !== null ? 'end' : 'start';
  }
}

// ── CUSTOM ICONS ──────────────────────────────────────────────────────────
function createPinIcon(color, label){
  return L.divIcon({
    className: '',
    html: `<div style="background:${color};width:32px;height:32px;border-radius:50% 50% 50% 0;
                transform:rotate(-45deg);border:3px solid #fff;
                box-shadow:0 2px 8px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center">
             <span style="transform:rotate(45deg);color:#fff;font-weight:700;font-size:12px">${label}</span>
           </div>`,
    iconSize:   [32, 32],
    iconAnchor: [16, 32],
  });
}

// ── INSTRUCTION BAR ───────────────────────────────────────────────────────
function setInstruction(msg, color='var(--green-mid)'){
  const bar = document.getElementById('map-instruction');
  if(bar){ bar.textContent = msg; bar.style.background = color; }
}

function setMapLoadState(state, message=''){
  const overlay = document.getElementById('map-load-state');
  const icon = document.getElementById('map-load-state-icon');
  const title = document.getElementById('map-load-state-title');
  const text = document.getElementById('map-load-state-message');
  const retry = document.getElementById('map-load-retry');

  if(!overlay) return;

  if(state === 'ready'){
    overlay.style.display = 'none';
    return;
  }

  overlay.style.display = 'flex';

  if(state === 'error'){
    if(icon) icon.textContent = '!';
    if(title) title.textContent = 'Subdivision road data unavailable';
    if(text) text.textContent = message || 'Unable to prepare the road network. Please try again.';
    if(retry) retry.style.display = 'inline-flex';
    return;
  }

  if(icon) icon.textContent = '⟳';
  if(title) title.textContent = 'Loading subdivision map...';
  if(text) text.textContent = message || 'Preparing Savannah Green Plains road data.';
  if(retry) retry.style.display = 'none';
}

function clearMapGraphLayers(){
  if(!sgpsMap) return;

  mapGraphLayers.forEach(layer => {
    if(sgpsMap.hasLayer(layer)) sgpsMap.removeLayer(layer);
  });

  mapGraphLayers = [];
}

function drawMapGraph(){
  if(!sgpsMap || !mapGraphReady) return;

  clearMapGraphLayers();

  MAP_EDGES.forEach(([from, to]) => {
    const a = MAP_NODES[from];
    const b = MAP_NODES[to];
    if(!a || !b) return;

    const edge = L.polyline(
      [[a[1], a[2]], [b[1], b[2]]],
      {
        color: '#43a047',
        weight: 2,
        opacity: 0.28,
        interactive: false
      }
    ).addTo(sgpsMap);

    mapGraphLayers.push(edge);
  });

  MAP_NODES.forEach(([id, lat, lng, label, type]) => {
    if(type === 'road') return;

    const marker = L.circleMarker(
      [lat, lng],
      {
        radius: 3,
        fillColor: '#166534',
        color: '#ffffff',
        weight: 1,
        fillOpacity: 0.75,
        interactive: false
      }
    ).addTo(sgpsMap);

    marker.bindTooltip(label, {
      permanent: false,
      direction: 'top'
    });

    mapGraphLayers.push(marker);
  });
}

function handleSubdivisionMapClick(e){
  if(!mapGraphReady){
    showToast(
      mapGraphLoading
        ? 'Subdivision road data is still loading. Please wait.'
        : 'Subdivision road data is unavailable. Please try loading the map again.'
    );
    return;
  }

  const lat = e.latlng.lat;
  const lng = e.latlng.lng;

  if(
    !SGPS_BOUNDARY ||
    !pointInsidePolygon(lat, lng, SGPS_BOUNDARY)
  ){
    showToast('Please select a point inside Savannah Green Plains Subdivision.');
    return;
  }

  const nearest = nearestNode(lat, lng);

  if(!nearest || nearest.id === null){
    showToast('No nearby road node found.');
    return;
  }

  const node = MAP_NODES[nearest.id];

  if(!node){
    showToast('Unable to find a valid road point.');
    return;
  }

  // The marker stays where the user clicked; the route is snapped to the
  // nearest point on a road when it is computed (see computeRoute).
  handleMapSelection(nearest.id, lat, lng, snappedLabel(lat, lng));
}

async function retryMapLoad(){
  if(mapGraphLoading) return;

  clearRoute();
  setInstruction('⟳ Loading subdivision road data...', 'var(--green-mid)');
  setMapLoadState('loading', 'Retrying the Savannah Green Plains road network.');

  const loaded = await loadOSMGraph();

  if(!loaded){
    setInstruction('! Subdivision road data unavailable', '#b91c1c');
    setMapLoadState('error', mapGraphError);
    showToast('Unable to load subdivision road data. Please try again.');
    return;
  }

  drawMapGraph();
  setMapLoadState('ready');
  setInstruction('🟢 Pick a place or click the map to start');
  await refreshMapPlaces();
  showToast('Subdivision road data loaded.');
}

// ── INIT MAP ──────────────────────────────────────────────────────────────
async function initMap(){

  if(sgpsMap) return;

  setMapLoadState('loading');
  setInstruction('⟳ Loading subdivision road data...', 'var(--green-mid)');

  sgpsMap = L.map(
    'sgps-map',
    { zoomControl: false }
  ).setView(
    [15.149585, 120.553193],
    17
  );

  L.control.zoom({ position: 'topright' }).addTo(sgpsMap);

  const tileLayer = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19
    }
  ).addTo(sgpsMap);

  tileLayer.on('tileerror', () => {
    if(mapTileErrorShown) return;
    mapTileErrorShown = true;
    showToast('Some base map tiles could not load. Check your internet connection.');
  });

  sgpsMap.on('click', handleSubdivisionMapClick);

  const loaded = await loadOSMGraph();

  if(!loaded){
    setInstruction('! Subdivision road data unavailable', '#b91c1c');
    setMapLoadState('error', mapGraphError);
    showToast('Unable to load subdivision road data. Please try again.');
    return;
  }

  drawMapGraph();
  setMapLoadState('ready');
  setInstruction('🟢 Pick a place or click the map to start');
  await refreshMapPlaces();
}

function setRoutePoint(which, nodeId, lat, lng, label){
  clearRouteOnly();

  const isStart = which === 'start';
  const existing = isStart ? startMarker : endMarker;
  if(existing) sgpsMap.removeLayer(existing);

  const marker = L.marker(
    [lat, lng],
    {
      // Same pin shape as the Map Places markers; CSS tints start green and destination red.
      icon: new L.Icon.Default({ className: isStart ? 'route-pin-start' : 'route-pin-end' }),
      zIndexOffset: 1000
    }
  ).addTo(sgpsMap);

  marker.bindTooltip(
    (isStart ? 'Start: ' : 'Destination: ') + label,
    { permanent: true, direction: 'top', offset: [0, -10] }
  ).openTooltip();

  if(isStart){
    startMarker = marker;
    startNodeId = nodeId;
    startLabelText = label;
  } else {
    endMarker = marker;
    endNodeId = nodeId;
    endLabelText = label;
  }
}

function clearEndPoint(){
  clearRouteOnly();
  if(endMarker){
    sgpsMap.removeLayer(endMarker);
    endMarker = null;
  }
  endNodeId = null;
  endLabelText = '';
}

function finishRouteSelection(){
  const a = startMarker?.getLatLng();
  const b = endMarker?.getLatLng();
  if(a && b && calculateDistance(a.lat, a.lng, b.lat, b.lng) < 5){
    showToast('Please choose a different destination.');
    return;
  }

  computeRoute(startNodeId, endNodeId);

  clickMode = 'start';
  setInstruction(
    '✓ Route calculated — click again for a new route',
    '#b45309'
  );
}

/*
  Map clicks and place-marker clicks alternate between start and destination.
  selectValue is set when a named place was clicked, so the Find a Route
  dropdown shows the same place.
*/
function handleMapSelection(
  nodeId,
  clickedLat,
  clickedLng,
  label,
  selectValue=''
){
  if(clickMode === 'start'){
    // After a finished route, a new click starts a fresh route.
    if(startNodeId !== null && endNodeId !== null){
      clearEndPoint();
      setRouteSelectValue('end', '');
    }

    setRoutePoint('start', nodeId, clickedLat, clickedLng, label);
    setRouteSelectValue('start', selectValue);

    // A destination picked earlier from the dropdown is kept.
    if(endNodeId !== null){
      finishRouteSelection();
      return;
    }

    clickMode = 'end';
    setInstruction(
      '🔴 Now pick or click your destination',
      '#b91c1c'
    );
    return;
  }

  setRoutePoint('end', nodeId, clickedLat, clickedLng, label);
  setRouteSelectValue('end', selectValue);

  if(startNodeId === null){
    clickMode = 'end';
    setInstruction('🟢 Pick or click your starting point');
    return;
  }

  finishRouteSelection();
}

function routeStreetSequence(path){
  const streets = [];
  for(let i = 0; i < path.length - 1; i++){
    const a = path[i];
    const b = path[i + 1];
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    const name = EDGE_ROAD_NAMES.get(key) || 'Unnamed Road';
    if(streets[streets.length - 1] !== name) streets.push(name);
  }
  return streets;
}

function formatComputeTime(ms){
  if(ms < 1) return '< 1 ms';
  if(ms < 10) return ms.toFixed(1) + ' ms';
  return Math.round(ms) + ' ms';
}

function computeRoute(startNodeId, endNodeId){

  clearRouteOnly();

  const startPin = startMarker ? startMarker.getLatLng() : { lat: MAP_NODES[startNodeId][1], lng: MAP_NODES[startNodeId][2] };
  const endPin = endMarker ? endMarker.getLatLng() : { lat: MAP_NODES[endNodeId][1], lng: MAP_NODES[endNodeId][2] };

  /*
    Snap both pins to the nearest point on a road, then add those two points
    to the graph TEMPORARILY by splitting the edges they lie on. Dijkstra
    itself is unchanged; it just starts and ends at the true positions.
  */
  const baseNodeCount = MAP_NODES.length;
  const baseEdgeCount = MAP_EDGES.length;
  const S = snapToRoad(startPin.lat, startPin.lng);
  const E = snapToRoad(endPin.lat, endPin.lng);
  if(!S || !E){
    showToast('No nearby road found.');
    return;
  }

  const startId = baseNodeCount;
  const endId = baseNodeCount + 1;
  const tempKeys = [];
  const addTempEdge = (from, to, weight, roadName) => {
    MAP_EDGES.push([from, to, weight]);
    const key = from < to ? `${from}-${to}` : `${to}-${from}`;
    EDGE_ROAD_NAMES.set(key, roadName);
    tempKeys.push(key);
  };

  let result = null;
  let computeMs = 0;
  let pathCoords = [];
  let streets = [];

  try {
    MAP_NODES.push([startId, S.lat, S.lng, S.roadName], [endId, E.lat, E.lng, E.roadName]);
    addTempEdge(startId, S.a, S.distA, S.roadName);
    addTempEdge(startId, S.b, S.distB, S.roadName);
    addTempEdge(endId, E.a, E.distA, E.roadName);
    addTempEdge(endId, E.b, E.distB, E.roadName);
    // Both points on the same road segment: allow going straight along it.
    if(S.a === E.a && S.b === E.b) addTempEdge(startId, endId, Math.abs(S.distA - E.distA), S.roadName);

    // Measure only the algorithm itself, not drawing the result.
    const startedAt = performance.now();
    result = dijkstra(startId, endId);
    computeMs = performance.now() - startedAt;

    if(result){
      pathCoords = result.path.map(id => [MAP_NODES[id][1], MAP_NODES[id][2]]);
      streets = routeStreetSequence(result.path);
    }
  } finally {
    // Remove the temporary points so the stored graph never changes.
    MAP_NODES.length = baseNodeCount;
    MAP_EDGES.length = baseEdgeCount;
    tempKeys.forEach(key => EDGE_ROAD_NAMES.delete(key));
  }

  if(!result){
    showToast('No path found between these points.');
    return;
  }

  // Orange = route along the roads; dashed = the short walk between a pin and its road.
  const routeLine = L.polyline(pathCoords, {
    color: '#ff9800', weight: 6, opacity: 0.95, lineJoin: 'round', lineCap: 'round'
  });
  const connectorStyle = { color: '#6b7280', weight: 3, opacity: 0.85, dashArray: '4 6' };
  const connectors = [
    [[startPin.lat, startPin.lng], [S.lat, S.lng]],
    [[E.lat, E.lng], [endPin.lat, endPin.lng]]
  ].filter(([p, q]) => calculateDistance(p[0], p[1], q[0], q[1]) > 2)
   .map(line => L.polyline(line, connectorStyle));

  routeLayer = L.featureGroup([routeLine, ...connectors]).addTo(sgpsMap);
  sgpsMap.fitBounds(routeLayer.getBounds(), { padding: [40, 40] });

  // Distance along the roads plus the short walks between each pin and its road.
  const distance = Math.round(result.distance + S.distance + E.distance);
  // Average walking speed of about 80 metres per minute (4.8 km/h).
  const walkMinutes = Math.max(1, Math.round(distance / 80));

  const namedStreets = streets.filter(name => name !== 'Unnamed Road');
  const viaText = namedStreets.length
    ? streets.map(name => name === 'Unnamed Road' ? 'side street' : name).join(' → ')
    : 'Subdivision side streets';

  const nodesVisited = Number(result.nodesVisited) || 0;

  const placeholder = document.getElementById('route-placeholder');
  if(placeholder) placeholder.style.display = 'none';

  const resultBox = document.getElementById('route-result');
  if(!resultBox) return;

  resultBox.style.display = 'block';

  const startLabel = startLabelText || MAP_NODES[startNodeId]?.[3] || 'Selected Start';
  const endLabel = endLabelText || MAP_NODES[endNodeId]?.[3] || 'Selected Destination';

  resultBox.innerHTML = `
      <div class="route-result-content">
        <div class="route-status">
          <span class="route-status-icon">✓</span>
          <div>
            <div class="route-result-title">
              Route Found
            </div>
            <div class="route-result-sub">
              Shortest available path
            </div>
          </div>
        </div>
        <div class="route-points">
          <div class="route-point">
            <span class="route-point-dot start"></span>
            <div>
              <span class="route-point-label">
                Start Point
              </span>
              <strong>
                ${escapeHTML(startLabel)}
              </strong>
            </div>
          </div>
          <div class="route-point-line"></div>
          <div class="route-point">
            <span class="route-point-dot destination"></span>
            <div>
              <span class="route-point-label">
                Destination
              </span>
              <strong>
                ${escapeHTML(endLabel)}
              </strong>
            </div>
          </div>
        </div>
        <div class="route-metrics">
          <div class="route-metric">
            <span class="route-metric-label">
              Distance
            </span>
            <strong>
              ${distance.toLocaleString()} m
            </strong>
          </div>
          <div class="route-metric">
            <span class="route-metric-label">
              Estimated Walk
            </span>
            <strong>
              ~${walkMinutes} min
            </strong>
          </div>
        </div>
        <div class="route-via">
          <span class="route-metric-label">Route via</span>
          <div>${escapeHTML(viaText)}</div>
        </div>
        ${currentUser?.isAdmin ? `<details class="route-algorithm-details">
          <summary>Algorithm details</summary>
          <dl>
            <div><dt>Algorithm</dt><dd>Dijkstra's shortest path</dd></div>
            <div><dt>Road graph</dt><dd>${MAP_NODES.length.toLocaleString()} nodes · ${MAP_EDGES.length.toLocaleString()} edges</dd></div>
            <div><dt>Start / end</dt><dd>Snapped to the nearest road segment (+2 temporary nodes)</dd></div>
            <div><dt>Nodes visited</dt><dd>${nodesVisited.toLocaleString()} of ${(MAP_NODES.length + 2).toLocaleString()}</dd></div>
            <div><dt>Nodes on route</dt><dd>${result.path.length.toLocaleString()}</dd></div>
            <div><dt>Computation time</dt><dd>${escapeHTML(formatComputeTime(computeMs))}</dd></div>
            <div><dt>Edge weights</dt><dd>Haversine distance in metres</dd></div>
          </dl>
        </details>` : ''}
      </div>
    `;
}

function clearRouteOnly(){

  if(routeLayer){

    sgpsMap.removeLayer(routeLayer);

    routeLayer = null;
  }
}

function resetMapView(){

  if(!sgpsMap) return;

  sgpsMap.setView(
    [15.149585, 120.553193],
    17
  );

}

function clearRoute(){

  clearRouteOnly();

  if(startMarker){
    sgpsMap.removeLayer(startMarker);
    startMarker = null;
  }

  if(endMarker){
    sgpsMap.removeLayer(endMarker);
    endMarker = null;
  }

  startNodeId = null;
  endNodeId = null;
  startLabelText = '';
  endLabelText = '';

  setRouteSelectValue('start', '');
  setRouteSelectValue('end', '');

  clickMode = 'start';

  setInstruction(
    '🟢 Pick a place or click the map to start'
  );

  const routeResult =
    document.getElementById('route-result');

  if(routeResult){
    routeResult.style.display = 'none';
    routeResult.innerHTML = '';
  }

  const placeholder =
    document.getElementById('route-placeholder');

  if(placeholder){
    placeholder.style.display = 'block';
  }
}

// ── "PIN YOUR STREET" PICKER (listing forms) ─────────────────────────────
/*
  Used by: List My Service (key "ls"), My Listing edit form ("svc") and
  List My Business ("biz"). The owner taps their street; the pin is moved
  onto the nearest road (snapToRoad), so it marks the street, never the
  house. Residents then get a "Directions" button on the listing.
*/
const roadPins = {};      // key → { lat, lng, label } or null
const roadPinMaps = {};   // key → { map, marker }

async function waitForRoadGraph(){
  if(mapGraphReady) return true;
  if(!mapGraphLoading) return loadOSMGraph();
  for(let i = 0; i < 100 && mapGraphLoading; i++) await new Promise(r => setTimeout(r, 150));
  return mapGraphReady;
}

function roadPinText(key){
  const pin = roadPins[key];
  const text = document.getElementById(key + '-pin-text');
  const clearBtn = document.getElementById(key + '-pin-clear');
  if(text){
    text.innerHTML = pin
      ? `${icon('map-pin')} Pinned: <strong>${escapeHTML(pin.label)}</strong>`
      : 'Not set yet. Tap “Set on map” and pick your street so residents can get directions.';
    text.classList.toggle('is-set', !!pin);
    if(pin) text.closest('.road-pin')?.classList.remove('pin-missing');
  }
  if(clearBtn) clearBtn.hidden = !pin;
}

/* The location pin is required on every listing form. Returns false (and
   points the owner to the field) when no street has been pinned yet. */
function requireRoadPin(key){
  if(roadPins[key]) return true;
  const field = document.getElementById(key + '-pin-text')?.closest('.road-pin');
  if(field){
    field.classList.add('pin-missing');
    field.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  showToast('Please set your location on the map.');
  return false;
}

/* Shows a saved pin (e.g. when editing) without opening the map. */
function setRoadPinValue(key, lat, lng){
  lat = Number(lat); lng = Number(lng);
  if(!lat || !lng){
    roadPins[key] = null;
  } else {
    const label = mapGraphReady ? snappedLabel(lat, lng, 'a side street') : 'your street';
    roadPins[key] = { lat, lng, label: label.replace(/^Near /, '') };
  }
  const holder = roadPinMaps[key];
  if(holder){
    if(holder.marker){ holder.map.removeLayer(holder.marker); holder.marker = null; }
    if(roadPins[key]) holder.marker = L.marker([lat, lng]).addTo(holder.map);
  }
  roadPinText(key);
}

function getRoadPin(key){
  return roadPins[key] ? { lat: roadPins[key].lat, lng: roadPins[key].lng } : null;
}

function clearRoadPin(key){
  setRoadPinValue(key, null, null);
  document.getElementById(key + '-pin-text')?.closest('.road-pin')?.classList.remove('pin-missing');
}

function placeRoadPin(key, lat, lng){
  if(!SGPS_BOUNDARY || !pointInsidePolygon(lat, lng, SGPS_BOUNDARY)){
    showToast('Please tap a street inside Savannah Green Plains.');
    return;
  }
  const snap = snapToRoad(lat, lng);
  if(!snap){ showToast('No nearby road found.'); return; }
  setRoadPinValue(key, snap.lat, snap.lng);
  const holder = roadPinMaps[key];
  if(holder) holder.map.panTo([snap.lat, snap.lng]);
}

async function openRoadPinPicker(key){
  const box = document.getElementById(key + '-pin-map');
  if(!box) return;
  box.hidden = false;

  const ready = await waitForRoadGraph();
  if(!ready){
    showToast('The subdivision map could not load. Please try again.');
    return;
  }

  if(!roadPinMaps[key]){
    const map = L.map(key + '-pin-canvas', { zoomControl: true }).setView([15.149585, 120.553193], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors', maxZoom: 19
    }).addTo(map);
    // Roads drawn on top so they can be tapped even if base tiles fail to load.
    MAP_EDGES.forEach(([from, to]) => {
      const a = MAP_NODES[from], b = MAP_NODES[to];
      if(a && b) L.polyline([[a[1], a[2]], [b[1], b[2]]], { color: '#16a34a', weight: 3, opacity: .45, interactive: false }).addTo(map);
    });
    const boundary = L.polygon(SGPS_BOUNDARY, { color: '#166534', weight: 2, fillOpacity: .03, interactive: false }).addTo(map);
    map.on('click', e => placeRoadPin(key, e.latlng.lat, e.latlng.lng));
    roadPinMaps[key] = { map, marker: null, boundary };
  }

  const holder = roadPinMaps[key];
  setTimeout(() => {
    holder.map.invalidateSize();
    const pin = roadPins[key];
    if(pin){
      if(!holder.marker) holder.marker = L.marker([pin.lat, pin.lng]).addTo(holder.map);
      holder.map.setView([pin.lat, pin.lng], 18);
    } else {
      holder.map.fitBounds(holder.boundary.getBounds(), { padding: [8, 8] });
    }
  }, 150);
}

function closeRoadPinPicker(key){
  const box = document.getElementById(key + '-pin-map');
  if(box) box.hidden = true;
}

function useMyLocationForPin(key){
  if(!navigator.geolocation){
    showToast('Your browser cannot share your location. Tap your street on the map instead.');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => placeRoadPin(key, pos.coords.latitude, pos.coords.longitude),
    () => showToast('Location not available. Tap your street on the map instead.'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// ── DIRECTIONS (from a provider or business card) ────────────────────────
/*
  Opens the Subdivision Map with the listing's pin as the destination.
  If a starting point is already chosen, the route is drawn at once;
  otherwise the resident taps where they are starting from.
*/
async function openDirectionsTo(lat, lng, label){
  lat = Number(lat); lng = Number(lng);
  if(!lat || !lng){
    showToast('This listing has no location yet.');
    return;
  }

  showPage('map');
  for(let i = 0; i < 120 && !(sgpsMap && mapGraphReady); i++){
    await new Promise(r => setTimeout(r, 150));
  }
  if(!(sgpsMap && mapGraphReady)){
    showToast('The subdivision map could not load. Please try again.');
    return;
  }

  sgpsMap.invalidateSize();
  if(endMarker) clearEndPoint();
  setRoutePoint('end', nearestNode(lat, lng).id, lat, lng, label);
  setRouteSelectValue('end', '');

  if(startNodeId !== null){
    finishRouteSelection();
    return;
  }

  clickMode = 'start';
  sgpsMap.setView([lat, lng], 17);
  setInstruction('🟢 Now pick or click where you are starting from');
  showToast('Destination set. Now choose your starting point on the map or in "From".');
}
