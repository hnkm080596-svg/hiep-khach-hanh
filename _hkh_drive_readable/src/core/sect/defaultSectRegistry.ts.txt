// Authoritative default MartialSectRegistry builder registering all 5 isolated Wu Xing sect modules.
// Kept separate from MartialSectSystem so core sect logic stays 100% Rule A13 compliant.

import { MartialSectRegistry } from './MartialSectRegistry'
import { caiBangModule } from './modules/cai_bang/caiBangModule'
import { daoHoaModule } from './modules/dao_hoa_dao/daoHoaModule'
import { nguDocModule } from './modules/ngu_doc/nguDocModule'
import { thieuLamModule } from './modules/thieu_lam/thieuLamModule'
import { voDangModule } from './modules/vo_dang/voDangModule'

export function createDefaultMartialSectRegistry(): MartialSectRegistry {
  const registry = new MartialSectRegistry()
  registry.register(thieuLamModule)
  registry.register(voDangModule)
  registry.register(nguDocModule)
  registry.register(daoHoaModule)
  registry.register(caiBangModule)
  return registry
}
