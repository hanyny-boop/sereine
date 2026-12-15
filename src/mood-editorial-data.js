import {moods} from './catalog'
export const moodNames=Object.keys(moods)
export const moodNotes={
 Calm:{title:'A quiet morning.\nRoom to breathe.',tags:['Calm','Airy neutrals','Soft daylight'],intro:'An open, gentle setting for slower mornings and a clear mind. Pale tones and tactile materials make everyday moments feel lighter.'},
 Cozy:{title:'Stay a little longer.\nFeel a little closer.',tags:['Cozy','Soft textures','Warm light'],intro:'Sink into soft layers and warm pools of light. A comforting space made for unwinding, gathering and feeling at home.'},
 Minimal:{title:'Less, beautifully\nconsidered.',tags:['Minimal','Clean lines','Quiet color'],intro:'A calm balance of form and function. Clear lines and a few considered objects give each part of the room space to breathe.'},
 Warm:{title:'Golden light.\nA natural welcome.',tags:['Warm','Honeyed woods','Earth tones'],intro:'Honeyed wood, natural texture and gentle light create an inviting room. A warm backdrop for shared meals and everyday rituals.'},
 Romantic:{title:'Soft curves.\nSofter moments.',tags:['Romantic','Gentle curves','Evening glow'],intro:'Layer soft textiles, quiet tones and intimate lighting. An expressive space that makes room for tender moments and a slower pace.'},
 Energetic:{title:'A little color.\nA lot of character.',tags:['Energetic','Playful accents','Bold details'],intro:'Bring your personality into the room with confident color and playful shapes. A lively mix, held together by thoughtful details.'}
}
export const moodPhoto=name=>moods[name].image
