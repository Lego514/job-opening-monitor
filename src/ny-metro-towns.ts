/**
 * The New York towns that count as greater NYC, for `isNycMetro` in rank.ts.
 *
 * The line is the New York half of the Census metro area (OMB Bulletin 23-01,
 * New York-Newark-Jersey City): the five boroughs plus Nassau, Suffolk,
 * Westchester, Rockland and Putnam. Orange and Dutchess counties belong to the
 * Kiryas Joel-Poughkeepsie-Newburgh area, so Middletown and Poughkeepsie are out.
 *
 * Towns are listed here, not the upstate ones, because this list is finite and
 * short: ten counties against fifty-two. The names are the postal ones employers
 * put in a location ("Jamaica, NY"). An unlisted town reads as upstate, so a
 * real metro town missing here must be added.
 */
const TOWNS_BY_COUNTY = {
  manhattan: `
    bryant park, chelsea, downtown, east harlem, east village, financial district, flatiron,
    flatiron district, harlem, hudson square, hudson yards, inwood, midtown, midtown east, midtown
    west, new york county, roosevelt island, soho, times square, tribeca, union square, upper east
    side, upper west side, wall street, washington heights, west village`,
  brooklynBronxStatenIsland: `
    bay ridge, bronx county, bushwick, coney island, crown heights, dumbo, flatbush, gowanus,
    greenpoint, industry city, kings county, manhattan beach, park slope, richmond county,
    riverdale, sunset park, williamsburg`,
  queens: `
    arverne, astoria, bayside, belle harbor, bellerose, breezy point, briarwood, cambria heights,
    college point, corona, douglaston, east elmhurst, elmhurst, far rockaway, flushing, forest
    hills, fresh meadows, glen oaks, glendale, hollis, howard beach, jackson heights, jamaica, kew
    gardens, laurelton, little neck, maspeth, middle village, oakland gardens, ozone park, queens
    county, queens village, rego park, richmond hill, ridgewood, rockaway beach, rockaway park,
    rosedale, saint albans, south ozone park, south richmond hill, springfield gardens, sunnyside,
    whitestone, woodhaven, woodside`,
  nassau: `
    albertson, atlantic beach, baldwin, bayville, bellmore, bethpage, brookville, carle place,
    cedarhurst, east garden city, east meadow, east norwich, east rockaway, east williston, elmont,
    farmingdale, floral park, franklin square, freeport, garden city, garden city park, glen cove,
    glen head, glenwood landing, great neck, greenvale, hempstead, hewlett, hicksville, island park,
    jericho, kings point, lake success, lawrence, levittown, locust valley, long beach, long island,
    lynbrook, malverne, manhasset, massapequa, massapequa park, merrick, mineola, mitchel field,
    nassau county, new cassel, new hyde park, north hempstead, north hills, north massapequa, north
    new hyde park, oceanside, old bethpage, old westbury, oyster bay, plainview, point lookout, port
    washington, rockville centre, roosevelt, roslyn, roslyn heights, sea cliff, seaford, south
    hempstead, syosset, uniondale, valley stream, wantagh, west hempstead, westbury, williston park,
    woodbury, woodmere`,
  suffolk: `
    amagansett, amityville, aquebogue, babylon, bay shore, bayport, bellport, blue point, bohemia,
    brentwood, bridgehampton, brightwaters, brookhaven, calverton, center moriches, centereach,
    centerport, central islip, cold spring harbor, commack, copiague, coram, cutchogue, deer park,
    dix hills, east farmingdale, east hampton, east islip, east moriches, east northport, east
    patchogue, east quogue, east setauket, eastport, edgewood, farmingville, fort salonga, great
    river, greenlawn, greenport, hampton bays, hauppauge, holbrook, holtsville, huntington,
    huntington station, islandia, islip, islip terrace, jamesport, kings park, lake grove, lake
    ronkonkoma, lindenhurst, manorville, mastic, mastic beach, mattituck, medford, melville, middle
    island, miller place, montauk, mount sinai, nesconset, north amityville, north babylon, north
    bay shore, northport, oakdale, patchogue, port jefferson, port jefferson station, quogue, ridge,
    riverhead, rocky point, ronkonkoma, sag harbor, saint james, sayville, selden, setauket, shelter
    island, shirley, shoreham, smithtown, sound beach, south setauket, southampton, southold,
    speonk, stony brook, suffolk county, upton, wading river, wainscott, water mill, west babylon,
    west islip, west sayville, westhampton, westhampton beach, wheatley heights, wyandanch, yaphank`,
  westchester: `
    amawalk, ardsley, armonk, bedford, bedford hills, briarcliff manor, bronxville, buchanan,
    chappaqua, cortlandt, cortlandt manor, cross river, croton on hudson, dobbs ferry, eastchester,
    elmsford, goldens bridge, greenburgh, harrison, hartsdale, hastings on hudson, hawthorne,
    irvington, jefferson valley, katonah, larchmont, mamaroneck, millwood, mohegan lake, montrose,
    mount kisco, mount pleasant, mount vernon, new rochelle, north salem, ossining, peekskill,
    pelham, pelham manor, pleasantville, port chester, pound ridge, purchase, rye, rye brook,
    scarsdale, shrub oak, sleepy hollow, somers, south salem, tarrytown, thornwood, tuckahoe,
    valhalla, west harrison, westchester, westchester county, white plains, yonkers, yorktown,
    yorktown heights`,
  rockland: `
    airmont, bardonia, blauvelt, chestnut ridge, clarkstown, congers, garnerville, haverstraw,
    hillburn, monsey, montebello, nanuet, new city, new square, nyack, orangeburg, orangetown,
    palisades, pearl river, piermont, pomona, ramapo, rockland county, sloatsburg, sparkill, spring
    valley, stony point, suffern, tappan, thiells, valley cottage, west haverstraw, west nyack`,
  putnam: `
    brewster, carmel, cold spring, garrison, mahopac, patterson, putnam county, putnam valley`,
};

const TOWNS: ReadonlySet<string> = new Set(
  Object.values(TOWNS_BY_COUNTY).flatMap((names) => names.split(",").map((name) => name.trim())),
);

/** "Mt Kisco" and "Hastings-on-Hudson" -> "mount kisco", "hastings on hudson". */
function normalizeTown(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\s-]+/g, " ")
    .trim()
    .replace(/^mt /, "mount ")
    .replace(/^st /, "saint ");
}

/** Is this New York town (named without its state) in greater NYC? */
export function isNyMetroTown(name: string): boolean {
  return TOWNS.has(normalizeTown(name));
}
