/** Morning until noon, afternoon until six, evening after that (like the web). */
export const greetingKey = (hour: number) =>
    hour < 5
        ? 'greeting-evening'
        : hour < 12
          ? 'greeting-morning'
          : hour < 18
            ? 'greeting-afternoon'
            : 'greeting-evening'
