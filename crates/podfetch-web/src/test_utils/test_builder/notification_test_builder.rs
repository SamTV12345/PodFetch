#[cfg(test)]
pub mod tests {
    use derive_builder::Builder;
    use fake::faker::chrono::en::Time;
    use fake::{Fake, Faker};
    use podfetch_notifications::domain::Notification;

    #[derive(Default, Builder, Debug)]
    #[builder(setter(into))]
    pub struct NotificationTestDataBuilder {
        pub message: String,
        pub status: String,
        pub created_at: String,
    }

    impl NotificationTestDataBuilder {
        pub fn new() -> NotificationTestDataBuilder {
            NotificationTestDataBuilder {
                status: "unread".to_string(),
                message: Faker.fake::<String>(),
                created_at: Time().fake::<String>(),
            }
        }
        pub fn random() -> NotificationTestDataBuilder {
            NotificationTestDataBuilder::new()
        }

        pub fn build(self) -> Notification {
            Notification {
                id: uuid::Uuid::nil(),
                message: Faker.fake::<String>(),
                status: self.status,
                created_at: Time().fake(),
                type_of_message: "Download".to_string(),
                ..Notification::default()
            }
        }
    }
}
