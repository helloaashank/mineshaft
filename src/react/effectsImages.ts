import absorption from '../../assets/effects/absorption.png'
import glowing from '../../assets/effects/glowing.png'
import instant_health from '../../assets/effects/instant_health.png'
import nausea from '../../assets/effects/nausea.png'
import slow_falling from '../../assets/effects/slow_falling.png'
import weakness from '../../assets/effects/weakness.png'
import bad_omen from '../../assets/effects/bad_omen.png'
import haste from '../../assets/effects/haste.png'
import invisibility from '../../assets/effects/invisibility.png'
import night_vision from '../../assets/effects/night_vision.png'
import slowness from '../../assets/effects/slowness.png'
import wither from '../../assets/effects/wither.png'
import blindness from '../../assets/effects/blindness.png'
import health_boost from '../../assets/effects/health_boost.png'
import jump_boost from '../../assets/effects/jump_boost.png'
import poison from '../../assets/effects/poison.png'
import speed from '../../assets/effects/speed.png'
import conduit_power from '../../assets/effects/conduit_power.png'
import hero_of_the_village from '../../assets/effects/hero_of_the_village.png'
import levitation from '../../assets/effects/levitation.png'
import regeneration from '../../assets/effects/regeneration.png'
import strength from '../../assets/effects/strength.png'
import dolphins_grace from '../../assets/effects/dolphins_grace.png'
import hunger from '../../assets/effects/hunger.png'
import luck from '../../assets/effects/luck.png'
import resistance from '../../assets/effects/resistance.png'
import unluck from '../../assets/effects/unluck.png'
import fire_resistance from '../../assets/effects/fire_resistance.png'
import instant_damage from '../../assets/effects/instant_damage.png'
import mining_fatigue from '../../assets/effects/mining_fatigue.png'
import saturation from '../../assets/effects/saturation.png'
import water_breathing from '../../assets/effects/water_breathing.png'
import darkness from '../../assets/effects/darkness.png'

interface Images {
  [key: string]: string;
}

// Export an object containing image URLs
export const images: Images = {
  absorption,
  glowing,
  instant_health,
  nausea,
  slow_falling,
  weakness,
  bad_omen,
  haste,
  invisibility,
  night_vision,
  slowness,
  wither,
  blindness,
  health_boost,
  jump_boost,
  poison,
  speed,
  conduit_power,
  hero_of_the_village,
  levitation,
  regeneration,
  strength,
  dolphins_grace,
  hunger,
  luck,
  resistance,
  unluck,
  bad_luck: unluck,
  good_luck: luck,
  fire_resistance,
  instant_damage,
  mining_fatigue,
  saturation,
  water_breathing,
  darkness
}
