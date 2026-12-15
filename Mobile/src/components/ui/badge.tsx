import { View } from '@/components/ui/native';
import { type PropsWithChildren } from 'react';

import { Text } from './text';

export function Badge({ children }: PropsWithChildren) {
  return (
    <View className="self-start rounded-full bg-primary-surface px-3 py-1.5">
      <Text className="text-xs font-bold text-primary">{children}</Text>
    </View>
  );
}
