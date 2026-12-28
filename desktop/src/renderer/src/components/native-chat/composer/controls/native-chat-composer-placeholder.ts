import type { NativeChatAfterStopSend } from '../submit/native-chat-composer-target'
import { translate } from '../../../../i18n/i18n'
import type { Translate } from '../../../../i18n/use-translate'
import { isMakerMindChatOnly } from '@/lib/makermind-product-policy'
import {
  NATIVE_CHAT_TURN_STATUS_COPY,
  NATIVE_CHAT_COMPOSER_PLACEHOLDER
} from '../../../../../../shared/native-chat/transcript/turns/native-chat-turn-status'

export function nativeChatComposerPlaceholder(
  hasPty: boolean,
  canSend: boolean,
  afterStop?: NativeChatAfterStopSend,
  t: Translate = translate
): string {
  if (!hasPty) {
    if (isMakerMindChatOnly()) {
      return t('makermind.chat.noConnection', '对话连接暂不可用，请重新打开对话或重试。')
    }
    return t(
      'components.native-chat.composer.noPty',
      'No live terminal — toggle back to reconnect.'
    )
  }
  if (!canSend) {
    return t('components.native-chat.composer.locked', 'Input is held by another device.')
  }
  if (afterStop === 'queue') {
    return t(
      'components.native-chat.status.queueAfterStop',
      NATIVE_CHAT_TURN_STATUS_COPY.queueAfterStop
    )
  }
  if (afterStop === 'send') {
    return t(
      'components.native-chat.status.sendAfterStop',
      NATIVE_CHAT_TURN_STATUS_COPY.sendAfterStop
    )
  }
  if (isMakerMindChatOnly()) {
    return t('makermind.chat.placeholder', '询问当前嘉立创工程，或讨论原理图、PCB 与硬件设计问题…')
  }
  return t('components.native-chat.composer.placeholder', NATIVE_CHAT_COMPOSER_PLACEHOLDER)
}
