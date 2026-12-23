use ekman_interfaces::{OrderStatus, Side};
use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["desk", "init"])]
pub struct DeskInitialized {
    pub admin: Address,
    pub cash: Address,
    pub share: Address,
    pub first_nav: i128,
}

#[contractevent(topics = ["desk", "open"])]
pub struct DeskOpened {
    pub desk: Address,
}

#[contractevent(topics = ["desk", "nav"])]
pub struct NavStruck {
    #[topic]
    pub day: u64,
    pub nav: i128,
}

#[contractevent(topics = ["desk", "approve"])]
pub struct InvestorApproved {
    #[topic]
    pub investor: Address,
}

#[contractevent(topics = ["desk", "freeze"])]
pub struct InvestorFrozen {
    #[topic]
    pub investor: Address,
}

#[contractevent(topics = ["desk", "clawback"])]
pub struct SharesClawedBack {
    #[topic]
    pub investor: Address,
    pub shares: i128,
}

#[contractevent(topics = ["desk", "order"])]
pub struct OrderPlaced {
    #[topic]
    pub order_id: u64,
    #[topic]
    pub investor: Address,
    pub side: Side,
    pub amount_in: i128,
    pub dealing_day: u64,
    pub settles_at: u64,
}

#[contractevent(topics = ["desk", "settle"])]
pub struct OrderSettled {
    #[topic]
    pub order_id: u64,
    #[topic]
    pub investor: Address,
    pub side: Side,
    pub status: OrderStatus,
    pub amount_out: i128,
    pub nav: i128,
}
