export async function getServerSideProps() {
  return {
    redirect: {
      destination: '/superadmin/akun',
      permanent: false,
    },
  };
}

export default function SuperadminIndex() {
  return null;
}