import httpStatus from "http-status";
import { defineSystemAbility } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import {
  daoSettingUpsert,
  type SettingUpdateData,
  daoSettingQuery,
} from "../dao/setting.js";

import { ApiError, parseSettings } from "../utils/index.js";
import { logger } from "./serviceLogging.js";

export const settingUpsertSettings = async (
  ability: AppAbility,
  data: SettingUpdateData[]
): Promise<boolean> => {
  try {
    await Promise.all(
      data.map((setting) =>
        daoSettingUpsert(
          ability,
          setting.key,
          {
            value: { json: setting.value },
            key: setting.key,
            scope: setting.scope,
          },
          { value: { json: setting.value } }
        )
      )
    ).catch((err) => {
      throw Error(err.message);
    });

    return true;
  } catch (err) {
    logger.info(err);
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      `Settings could not be saved`
    );
  }
};

export const getSettings = async (scope: string) => {
  // the server reads its own settings: the caller of a page does not need a right for that
  const settingsInDb = await daoSettingQuery(defineSystemAbility(), {
    scope,
  });
  return parseSettings(settingsInDb);
};

const defaults = {
  getSettings,
  settingUpsertSettings,
};

export default defaults;
